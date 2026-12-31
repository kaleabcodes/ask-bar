// Compact list results and app-browser tiles share selection and activation.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {highlightMatch} from '../core/search.js';

export const ResultRow = GObject.registerClass(
class ResultRow extends St.Button {
    constructor(result, {compact = false, wrapSubtitle = false, query = '', grid = false, topHit = false} = {}) {
        super({
            style_class: grid ? 'ab-tile' : 'ab-row', track_hover: true, can_focus: false,
            reactive: Boolean(result.activate || result.fill || result.actions), x_expand: true,
            accessible_name: [result.title, result.subtitle, result.kind].filter(Boolean).join('. '),
        });
        const box = new St.BoxLayout({style_class: grid ? 'ab-tile-box' : 'ab-row-box',
            orientation: grid ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL,
            x_expand: true, y_expand: grid,
            y_align: grid ? Clutter.ActorAlign.START : Clutter.ActorAlign.FILL});
        const icon = result.createIcon();
        if ('icon_size' in icon)
            icon.icon_size = result.id.startsWith('app:') ? (grid ? 64 : 32) : (grid ? 44 : 24);
        // A fixed-width slot keeps titles aligned whatever the icon size.
        box.add_child(new St.Bin({child: icon, style_class: grid ? 'ab-tile-icon' : 'ab-row-icon',
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER}));
        const text = new St.BoxLayout({style_class: grid ? 'ab-tile-text' : wrapSubtitle ? 'ab-row-text-stacked' : 'ab-row-text',
            orientation: wrapSubtitle || grid ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL,
            x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const title = new St.Label({style_class: grid ? 'ab-tile-title' : 'ab-row-title'});
        title.clutter_text.single_line_mode = true;
        title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        title.clutter_text.set_markup(highlightMatch(result.title, query));
        text.add_child(title);
        // Tiles only need it to tell apart apps with the same name.
        if (result.subtitle && !compact && (!grid || result.id.startsWith('app:'))) {
            const subtitle = new St.Label({text: result.subtitle, style_class: grid ? 'ab-tile-subtitle' : 'ab-row-subtitle',
                y_align: Clutter.ActorAlign.CENTER});
            subtitle.clutter_text.single_line_mode = !wrapSubtitle;
            subtitle.clutter_text.ellipsize = wrapSubtitle ? Pango.EllipsizeMode.NONE : Pango.EllipsizeMode.END;
            subtitle.clutter_text.line_wrap = wrapSubtitle;
            subtitle.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            text.add_child(subtitle);
        }
        box.add_child(text);
        if (!grid) {
            const kind = topHit ? 'Top Hit' : result.id.startsWith('app:') ? (result.running ? 'Running' : '') : result.kind;
            box.add_child(new St.Label({text: kind, visible: Boolean(kind), style_class: 'ab-row-kind',
                y_align: Clutter.ActorAlign.CENTER}));
        }
        this.set_child(box);
    }

    setSelected(selected) {
        if (selected && this.reactive)
            this.add_style_pseudo_class('selected');
        else
            this.remove_style_pseudo_class('selected');
    }
});
