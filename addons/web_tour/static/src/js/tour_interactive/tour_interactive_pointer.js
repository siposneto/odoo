import { Component, reactive, useEffect, useRef } from "@odoo/owl";
import { getScrollParent } from "@web_tour/js/utils/tour_utils";
import { browser } from "@web/core/browser/browser";

export class TourInteractivePointer {
    constructor(env) {
        this.env = env;
        this.pointerOverlay = document.createElement("div");
        this.pointerOverlay.classList.add("o_tour_trigger");
        this.removePopover = () => {};
        this.removeOverlay = () => {};
        this.isOpen = false;
        this.overlayProps = reactive({
            width: 0,
            height: 0,
            top: 0,
            left: 0,
            outsideScreen: false,
        });
    }

    /**
     * Point to a given HTML element or the part of the sreen
     * where to scroll to get to the element.
     * 
     * @param {HTMLElement} el 
     * @param {Object} action The action of an interactive tour steps
     */
    pointTo(el, action) {
        const { width, height, top, left } = el.getBoundingClientRect();
        this.overlayProps.width = width;
        this.overlayProps.height = height;
        this.overlayProps.top = top;
        this.overlayProps.left = left;
        this.overlayProps.outsideScreen = this.getTriggerPosition(el).startsWith("out-");

        if (!this.isOpen) {
            const popoverProps = {
                onEnd: () => this.onStopClicked(),
                content: action.content,
            };

            if (this.getTriggerPosition(el).startsWith("out-")) {
            } else {
                this.removePopover = this.env.services.popover.add(el, TourPointer, popoverProps, {
                    closeOnClickAway: false,
                    popoverClass: "m-1",
                    position: action.tooltipPosition,
                });
            }

            this.removeOverlay = this.env.services.overlay.add(
                TourPointerOverlay,
                this.overlayProps
            );
            this.isOpen = true;
        }
    }

    remove() {
        this.removePopover();
        this.removeOverlay();
        this.isOpen = false;
    }

    async onStopClicked() {
        await this.env.services.orm.call("res.users", "switch_tour_enabled", [false]);
        browser.location.reload();
    }

    /**
     * Get the position of the element on the view
     * @param {HTMLElement} el
     * @returns {"out-top"|"out-bottom"|"out-left"|"out-right"|"in"}
     */
    getTriggerPosition(el) {
        const rect = el.getBoundingClientRect();
        const containerRect = getScrollParent(el).getBoundingClientRect();
        if (rect.bottom <= containerRect.top) {
            return "out-top";
        } else if (rect.top >= containerRect.bottom) {
            return "out-bottom";
        } else if (rect.right <= containerRect.left) {
            return "out-left";
        } else if (rect.left >= containerRect.right) {
            return "out-right";
        } else {
            return "in";
        }
    }
}

class TourPointer extends Component {
    static props = {
        onEnd: { type: Function },
        content: { type: String },
        close: { type: Function },
    };
    static template = "web_tour.TourInteractivePointer.Content";
}

class TourPointerOverlay extends Component {
    static props = {
        width: { type: Number },
        height: { type: Number },
        top: { type: Number },
        left: { type: Number },
        outsideScreen: { type: Boolean },
    };
    static template = "web_tour.TourPointerOverlay";

    setup() {
        this.tourOverlay = useRef("tourOverlay");
        useEffect(() => {
            if (this.tourOverlay.el) {
                this.tourOverlay.el.style.width = this.props.width + "px";
                this.tourOverlay.el.style.height = this.props.height + "px";
                this.tourOverlay.el.style.top = this.props.top + "px";
                this.tourOverlay.el.style.left = this.props.left + "px";
            }

            if (this.props.outsideScreen) {
                
            }
        });
    }
}
