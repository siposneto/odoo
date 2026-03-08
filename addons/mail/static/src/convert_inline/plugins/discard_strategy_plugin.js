import { Plugin } from "../plugin";

export class DiscardStrategyPlugin extends Plugin {
    static id = "discardStrategy";
    resources = {
        pick_layout_strategy_overrides: this.pickLayoutStrategy.bind(this),
        should_use_discard_strategy_predicates: [this.isInvisible.bind(this)],
    };

    pickLayoutStrategy({ nodeInfo, layoutToBlocks }, delegated) {
        if (!this.checkPredicates("should_use_discard_strategy_predicates")) 
    }

    isInvisible({ nodeInfo, layoutToBlocks }) {
        
    }
}
