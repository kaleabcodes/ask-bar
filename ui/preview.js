// On-demand file previews. Reads are asynchronous, bounded and cancelled on close.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {isCancelled} from '../lib/async.js';

Gio._promisify(Gio.File.prototype, 'query_info_async');

export const FilePreview = GObject.registerClass(
class FilePreview extends St.BoxLayout {
    constructor() {
        super({style_class: 'ab-preview', orientation: Clutter.Orientation.VERTICAL, visible: false});
        this._cancel = null;
        this.resultId = null; // of the file shown
        this._title = new St.Label({style_class: 'ab-preview-title'});
        this._path = new St.Label({style_class: 'ab-row-subtitle'});
        this._path.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
        this._image = new St.Icon({icon_size: 144, visible: false, x_align: Clutter.ActorAlign.CENTER});
        this._body = new St.Label({style_class: 'ab-preview-body'});
        this._body.clutter_text.line_wrap = true;
        this._body.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        this._body.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._scroll = new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true});
        // Only scrollable containers fit in a scroll view, not a bare label.
        const content = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        content.add_child(this._body);
        this._scroll.set_child(content);
        for (const actor of [this._title, this._path, this._image, this._scroll])
            this.add_child(actor);
        this.connect('destroy', () => this._cancel?.cancel());
    }

    setMaxHeight(height) {
        this._scroll.set_style(`max-height: ${Math.min(height, 220)}px;`);
    }

    close() {
        this._cancel?.cancel();
        this._cancel = null;
        this._image.gicon = null;
        this.resultId = null;
        this.hide();
    }

    async showResult(result) {
        this.close();
        const cancel = new Gio.Cancellable();
        this._cancel = cancel;
        this.resultId = result.id;
        const file = Gio.File.new_for_path(result.id.slice(5));
        this._title.text = result.title;
        this._path.text = file.get_path();
        this._body.text = 'Loading preview…';
        this._image.hide();
        this.show();
        try {
            const info = await file.query_info_async('standard::size,standard::type,standard::content-type',
                Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancel);
            if (cancel.is_cancelled())
                return;
            const type = info.get_content_type() ?? '';
            const size = info.get_size();
            if (info.get_file_type() === Gio.FileType.DIRECTORY) {
                this._body.text = 'Folder · Enter to open · Actions to reveal or copy its path';
            } else if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type) && size <= 8 * 1024 * 1024) {
                this._image.gicon = new Gio.FileIcon({file});
                this._image.show();
                this._body.text = GLib.format_size(size);
            } else if (Gio.content_type_is_a(type, 'text/plain') || /json|javascript|xml|shellscript/.test(type)) {
                const stream = await file.read_async(GLib.PRIORITY_DEFAULT, cancel);
                let bytes;
                try {
                    bytes = (await stream.read_bytes_async(8192, GLib.PRIORITY_DEFAULT, cancel)).toArray();
                } finally {
                    await stream.close_async(GLib.PRIORITY_DEFAULT, null);
                }
                if (!cancel.is_cancelled()) {
                    const text = new TextDecoder().decode(bytes).replaceAll('\0', '');
                    this._body.text = text || 'Empty file';
                    if (size > bytes.length)
                        this._body.text += '\n\n… Preview truncated · Enter to open the full file';
                }
            } else {
                const description = Gio.content_type_get_description(type) || 'File';
                this._body.text = `${description} · ${GLib.format_size(size)}\nEnter to open in its default application`;
            }
        } catch (error) {
            if (!isCancelled(error) && !cancel.is_cancelled())
                this._body.text = `Preview unavailable: ${error.message}`;
        }
    }
});
