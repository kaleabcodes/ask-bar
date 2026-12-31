// Compact list results and app-browser tiles share selection and activation.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {highlightMatch} from '../core/search.js';

// Every row of these lists would repeat the same label.
const QUIET_KINDS = ['System', 'Web'];

function kindLabel({id, kind, running}) {
    if (id.startsWith('app:'))
        return running ? 'Running' : '';
    return QUIET_KINDS.includes(kind) ? '' : kind;
}

export const ResultRow = GObject.registerClass(
class ResultRow extends St.Button {
    constructor(result, {compact = false, wrapSubtitle = false, query = '', grid = false, small = false, topHit = false} = {}) {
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
            icon.icon_size = iconSize(result.id.startsWith('app:'), grid, small);
        // A fixed-width slot keeps titles aligned whatever the icon size.
        box.add_child(new St.Bin({child: icon, style_class: grid ? 'ab-tile-icon' : 'ab-row-icon',
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER}));
        const text = new St.BoxLayout({style_class: grid ? 'ab-tile-text' : wrapSubtitle ? 'ab-row-text-stacked' : 'ab-row-text',
            orientation: wrapSubtitle || grid ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL,
            x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const title = new St.Label({style_class: grid ? 'ab-tile-title' : 'ab-row-title'});
        // Tiles wrap long names; the stylesheet caps them at two lines.
        title.clutter_text.single_line_mode = !grid;
        title.clutter_text.line_wrap = grid;
        title.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        title.clutter_text.set_markup(highlightMatch(result.title, query));
        text.add_child(title);
        // Tiles only show whether a toggle is on, or what tells apart apps
        // with the same name.
        const detail = !grid ? (compact ? '' : result.subtitle)
            : result.state ?? (result.id.startsWith('app:') && !compact ? result.subtitle : '');
        if (detail) {
            const subtitle = new St.Label({text: detail, style_class: grid ? 'ab-tile-subtitle' : 'ab-row-subtitle',
                y_align: Clutter.ActorAlign.CENTER});
            subtitle.clutter_text.single_line_mode = !wrapSubtitle;
            subtitle.clutter_text.ellipsize = wrapSubtitle ? Pango.EllipsizeMode.NONE : Pango.EllipsizeMode.END;
            subtitle.clutter_text.line_wrap = wrapSubtitle;
            subtitle.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            text.add_child(subtitle);
        }
        box.add_child(text);
        if (!grid) {
            const kind = topHit ? 'Top Hit' : kindLabel(result);
            box.add_child(new St.Label({text: kind, visible: Boolean(kind), style_class: 'ab-row-kind',
                y_align: Clutter.ActorAlign.CENTER}));
        }
        this.set_child(box);
    }

    // A scrolling list gives its children their minimum height, which for
    // wrapped text is a single line. Always ask for the full height.
    vfunc_get_preferred_height(forWidth) {
        const [, natural] = super.vfunc_get_preferred_height(forWidth);
        return [natural, natural];
    }

    setSelected(selected) {
        if (selected && this.reactive)
            this.add_style_pseudo_class('selected');
        else
            this.remove_style_pseudo_class('selected');
    }
});

// Symbolic icons fill their box, so they look right a bit smaller than apps.
function iconSize(isApp, grid, small) {
    if (grid)
        return isApp ? (small ? 48 : 64) : (small ? 32 : 44);
    return isApp ? (small ? 24 : 32) : (small ? 20 : 24);
}
