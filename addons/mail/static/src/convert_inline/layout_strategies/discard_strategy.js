import { LayoutStrategy } from "./default_strategy";

export class DiscardLayoutStrategy extends LayoutStrategy {
    get discardSubTree() {
        return true;
    }
}
