import { Plugin } from "../plugin";

export class DiscardStrategyPlugin extends Plugin {
    static id = "discardStrategy";
    resources = {
        pick_layout_strategy_overrides: this.pickLayoutStrategy.bind(this),
    };

    pickLayoutStrategy({ nodeInfo, layoutToBlocks }, delegated) {
        
    }
}
