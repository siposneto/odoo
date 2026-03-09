import { BuilderAction } from "@html_builder/core/builder_action";
import { BaseOptionComponent } from "@html_builder/core/utils";
import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";

export class ListGroupOption extends BaseOptionComponent {
    static template = "website.ListGroupOption";
    static selector = ".s_list_group";
}

class ListGroupOptionPlugin extends Plugin {
    static id = "listGroupOption";
    resources = {
        builder_options: [ListGroupOption],
        so_content_addition_selector: [".s_list_group"],
        builder_actions: {
            ReplaceListIconAction,
        },
    };
}

export class ReplaceListIconAction extends BuilderAction {
    static id = "replaceListIcon";
    static dependencies = ["media"];

    async load() {
        return new Promise((resolve) => {
            const onClose = this.dependencies.media.openMediaDialog({
                visibleTabs: ["ICONS"],
                save: (iconEl) => resolve(iconEl),
            });
            onClose.then(resolve);
        });
    }

    apply({ editingElement, loadResult: savedIconEl }) {
        if (!savedIconEl) {
            return;
        }
        savedIconEl.style.display = "none";
        // Temporarily add the icon to the DOM to read its unicode.
        editingElement.appendChild(savedIconEl);
        const iconContent = getComputedStyle(savedIconEl, "::before").content;
        editingElement.removeChild(savedIconEl);
        const char = iconContent.replace(/['"]/g, "");
        // Convert the raw character to a readable "\fXXX" CSS escape.
        const iconUnicode = `"\\${char.charCodeAt(0).toString(16)}"`;
        editingElement.style.setProperty("--s_list_group-icon-content", iconUnicode);
    }
}

registry.category("website-plugins").add(ListGroupOptionPlugin.id, ListGroupOptionPlugin);
