import { DiscardLayoutStrategy } from "../layout_strategies/discard_strategy";
import { Plugin } from "../plugin";
import { EMAIL_DESKTOP_DIMENSIONS } from "../hooks";
import { registry } from "@web/core/registry";
import { useShorthands } from "./hooks";

export class DiscardStrategyPlugin extends Plugin {
    static id = "discardStrategy";
    static dependencies = ["layoutSnapshotCache"];
    resources = {
        pick_layout_strategy_overrides: this.pickLayoutStrategy.bind(this),
        should_use_discard_strategy_predicates: this.isInvisible.bind(this),
    };

    setup() {
        useShorthands(this, "layoutSnapshotCache", [
            "getBoundingClientRect",
            "getNodeClusterRange",
        ]);
    }

    pickLayoutStrategy(properties, delegated) {
        if (!this.checkPredicates("should_use_discard_strategy_predicates", properties)) {
            return;
        }
        delegated.strategy = new DiscardLayoutStrategy(properties);
        return true;
    }

    isInvisible({ nodeInfo, layoutToBlocks }) {
        let { rect } = layoutToBlocks.get(EMAIL_DESKTOP_DIMENSIONS) ?? {};
        if (!rect) {
            rect = this.getBoundingClientRect(nodeInfo.referenceNode);
        }
        if (rect?.width === 0 || rect?.height === 0) {
            return true;
        } else {
            console.log(rect);
        }
    }
}

registry
    .category("mail-html-conversion-plugins")
    .add(DiscardStrategyPlugin.id, DiscardStrategyPlugin);
