export class LayoutStrategy {
    nodeInfo;

    constructor({ nodeInfo, layoutToBlocks }) {
        this.nodeInfo = nodeInfo;
        nodeInfo.setLayoutStrategy(this);
        this.layoutToBlocks = layoutToBlocks;
    }

    render() {
        return this.nodeInfo.fragment;
    }

    get discardSubTree() {
        return false;
    }
}
