import { useState } from "@web/owl2/utils";
import { CheckBox } from "@web/core/checkbox/checkbox";
import { Component } from "@odoo/owl";
import { useService } from "@web/core/utils/hooks";

export class DraftModeSystrayItem extends Component {
    static template = "website.DraftModeSystrayItem";
    static components = {
        CheckBox,
    };
    static props = {};
    setup() {
        this.websiteService = useService("website");
        this.state = useState({ isDraftMode: this.websiteService.isDraftMode });
    }

    toggleDraftMode() {
        const newDraftMode = !this.state.isDraftMode;
        this.state.isDraftMode = newDraftMode;
        this.websiteService.isDraftMode = newDraftMode;

        // Reload the iframe with or without the draft_preview query param so
        // the backend rendering pipeline picks up arch_draft (or arch) accordingly.
        const contentWindow = this.websiteService.contentWindow;
        if (!contentWindow) {
            return;
        }
        const { origin, pathname, search } = contentWindow.location;
        const safeUrl = new URL(pathname + search, origin);
        if (newDraftMode) {
            safeUrl.searchParams.set("draft_preview", "1");
        } else {
            safeUrl.searchParams.delete("draft_preview");
        }
        contentWindow.location.href = safeUrl.pathname + safeUrl.search;
    }
}
