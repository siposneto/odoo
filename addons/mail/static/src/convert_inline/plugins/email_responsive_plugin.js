import { Plugin } from "../plugin";
import { registry } from "@web/core/registry";
import { EMAIL_DESKTOP_DIMENSIONS, EMAIL_MOBILE_DIMENSIONS } from "../hooks";
import { memoize } from "@web/core/utils/functions";
import { useShorthands } from "./hooks";
import {
    Band,
    LayoutCluster,
    getOverlapY,
    LayoutBlock,
    getContainerPadding,
} from "./responsive_utils";
import { LayoutStrategy } from "../layout_strategies/default_strategy";

const BLOCK_TAG_NAMES = [
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "BLOCKQUOTE",
    "DETAILS",
    "DIALOG",
    "DD",
    "DIV",
    "DL",
    "DT",
    "FIELDSET",
    "FIGCAPTION",
    "FIGURE",
    "FOOTER",
    "FORM",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HEADER",
    "HGROUP",
    "HR",
    "LI",
    "MAIN",
    "NAV",
    "OL",
    "P",
    "PRE",
    "SECTION",
    "TABLE",
    "UL",
    "SELECT",
    "OPTION",
    "TR",
    "TD",
    "TBODY",
    "THEAD",
    "TH",
];

export class ResponsivePlugin extends Plugin {
    static id = "ResponsivePlugin";
    static dependencies = ["layoutSnapshotCache", "vDomPlugin"];
    resources = {
        reference_content_loaded_handlers: this.computeEmailHtmlStructure.bind(this),
        update_layout_dimensions_handlers: this.onUpdateLayoutDimensions.bind(this),
    };

    setup() {
        useShorthands(this, "layoutSnapshotCache", [
            "getBoundingClientRect",
            "getNodeClusterRange",
            "getStylePropertyValue",
        ]);
        useShorthands(this, "vDomPlugin", ["getNodeInfo", "processChildNodes"]);
        this.layoutToFilters = new Map(); // layoutDimensions (desktop/mobile) -> filterClusterNodes function
        this.layoutToBlocks = new Map(); // layoutDimensions (desktop/mobile) -> map: element -> LayoutBlock
        this.layoutToClusters = new Map(); // layoutDimensions (desktop/mobile) -> map: parent -> Array<LayoutCluster>
    }

    getLayoutToBlocks() {
        if (!this.layoutToBlocks.has(this.layoutDimensions)) {
            this.layoutToBlocks.set(this.layoutDimensions, new WeakMap());
        }
        return this.layoutToBlocks.get(this.layoutDimensions);
    }

    getLayoutToClusters() {
        if (!this.layoutToClusters.has(this.layoutDimensions)) {
            this.layoutToClusters.set(this.layoutDimensions, new WeakMap());
        }
        return this.layoutToClusters.get(this.layoutDimensions);
    }

    getLayoutFilter() {
        if (!this.layoutToFilters.has(this.layoutDimensions)) {
            const ignoredNodes = new WeakSet();
            const filterClusterNodes = memoize((node) => {
                this.computeLayoutClusters(node, ignoredNodes);
            });
            this.layoutToFilters.set(this.layoutDimensions, (node) => {
                if (ignoredNodes.has(node)) {
                    return NodeFilter.FILTER_REJECT;
                }
                filterClusterNodes(node);
                return NodeFilter.FILTER_ACCEPT;
            });
        }
        return this.layoutToFilters.get(this.layoutDimensions);
    }

    createReferenceTreeWalker(filter = () => NodeFilter.FILTER_ACCEPT) {
        return this.config.referenceDocument.createTreeWalker(
            this.config.reference,
            NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
            filter
        );
    }

    /**
     * Custom `isBlock` function using the email_layout_snapshot_cache
     */
    isBlock(node) {
        if (!node || node.nodeType !== Node.ELEMENT_NODE || !node.isConnected) {
            return false;
        }
        if (node.nodeName === "BR") {
            // see html_editor isBlock for explanation (browser compatibility)
            return false;
        }
        const display = this.getStylePropertyValue(node, "display");
        if (display && display !== "none") {
            return !display.includes("inline") && display !== "contents";
        }
        return BLOCK_TAG_NAMES.includes(node.nodeName);
    }

    // Algorithm to organize blocks between each other in a email sensible way.
    // It will completely disregard the style of the reference, and only
    // consider the desktop dimensions as well as the mobile dimensions of each
    // block. It will consider overlapping blocks as a whole if they overlap in
    // mobile and in desktop modes

    computeEmailHtmlStructure() {
        this.parseWithDimensions(EMAIL_DESKTOP_DIMENSIONS);
        this.parseWithDimensions(EMAIL_MOBILE_DIMENSIONS);
        this.applyLayoutStrategies();
        // TODO EGGMAIL: create final layout based on measured layouts
    }

    applyLayoutStrategies() {
        // TODO EGGMAIL: create a tree walker to go over every node in the reference
        // every node should have a "strategy" resulting in a fragment, even if
        // it's ignore/do nothing/skip descendants
        // treeWalker could/should ignore descendants of nodes where the strategy
        // is to ignore descendants
        // review current rendering loop and how it applies fragments
        const rejectedNodes = new WeakSet();
        const treeWalker = this.createReferenceTreeWalker((node) => {
            if (rejectedNodes.has(node)) {
                // TODO EGGMAIL: evaluate if we should apply the Reject strategy
                // on rejectedNodes instead of rejecting them here?
                // or we can just ignore nodes without a strategy during vdom
                return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_ACCEPT;
        });
        let node = treeWalker.root;
        do {
            const layoutToBlocks = new Map(); // map layout to bands for this el
            for (const layoutDimensions of this.layoutToBlocks.keys()) {
                layoutToBlocks.set(
                    layoutDimensions,
                    this.layoutToBlocks.get(layoutDimensions).get(node)
                );
            }
            let strategy;
            const nodeInfo = this.getNodeInfo(node);
            if (!nodeInfo.strategy) {
                const delegated = { strategy };
                const properties = { nodeInfo, layoutToBlocks };
                if (this.delegateTo("pick_layout_strategy_overrides", properties, delegated)) {
                    ({ strategy } = delegated);
                } else {
                    strategy = new LayoutStrategy(properties);
                }
            }
            console.log(strategy);
            if (strategy.rejectSubTree) {
                this.processChildNodes(node, (child) => {
                    rejectedNodes.add(child);
                });
            }
        } while ((node = treeWalker.nextNode()));
    }

    parseWithDimensions(dimensions) {
        const originalDimensions = this.layoutDimensions;
        if (this.layoutDimensions.width !== dimensions.width) {
            this.config.updateLayoutDimensions(dimensions);
        }
        this.computeLayoutBlocks();
        if (this.layoutDimensions.width !== originalDimensions.width) {
            this.config.updateLayoutDimensions(originalDimensions);
        }
    }

    /**
     * TODO EGGMAIL: DISCLAIMER:
     * Only consider clusters of elements that are direct childNodes of their parent
     * any style that disregard the DOM hierarchy (eg position: absolute) is not
     * supported
     */
    computeLayoutClusters(parent, ignoredInlineNodes) {
        const layoutClusters = [];
        this.processChildNodes(parent, (child) => {
            const isBlock = this.isBlock(child);
            const prevCluster = layoutClusters.at(-1);
            const cluster =
                isBlock || !prevCluster || prevCluster.isBlock
                    ? new LayoutCluster([child], isBlock)
                    : prevCluster;
            if (!isBlock) {
                ignoredInlineNodes.add(child);
            }
            if (cluster !== prevCluster) {
                layoutClusters.push(cluster);
            } else {
                cluster.nodes.push(child);
            }
        });
        this.getLayoutToClusters().set(parent, layoutClusters);
        return layoutClusters;
    }

    computeLayoutBands(layoutClusters) {
        let bands = new Set();
        for (const layoutCluster of layoutClusters) {
            const nodes = layoutCluster.nodes;
            layoutCluster.rect = this.getBoundingClientRect(
                layoutCluster.isBlock
                    ? layoutCluster.nodes[0]
                    : this.getNodeClusterRange(nodes.at(0), nodes.at(-1))
            );
            if (layoutCluster.rect.height === 0 || layoutCluster.rect.width === 0) {
                continue;
            }
            const bandCandidates = [];
            for (const band of bands) {
                if (getOverlapY(band, layoutCluster.rect)) {
                    bandCandidates.push(band);
                }
            }
            let band = bandCandidates.shift();
            if (!band) {
                band = new Band();
                bands.add(band);
            }
            bands = bands.difference(new Set(bandCandidates));
            for (const candidate of bandCandidates) {
                band.merge(candidate);
            }
            band.addLayoutCluster(layoutCluster);
        }
        for (const band of bands) {
            // TODO EGGMAIL: sorting is not perfect (clusters with same center position are "identical")
            band.layoutClusters.sort((layoutCluster1, layoutCluster2) => {
                const { left: l1, width: w1 } = layoutCluster1;
                const { left: l2, width: w2 } = layoutCluster2;
                return l1 + w1 / 2 - (l2 + w2 / 2);
            });
        }
        return Array.from(bands).sort((band1, band2) => band1.top - band2.top);
    }

    computeLayoutBlock(node, bands) {
        const layoutBlock = new LayoutBlock(
            node,
            bands,
            this.getBoundingClientRect(
                node.nodeType === Node.ELEMENT_NODE ? node : this.getNodeClusterRange(node)
            )
        );
        const firstBand = layoutBlock.bands.at(0);
        const lastBand = layoutBlock.bands.at(-1);
        const rect = layoutBlock.rect;
        const bandsRect = {
            top: firstBand?.top ?? rect.top,
            bottom: lastBand?.bottom ?? rect.bottom,
        };
        for (const band of bands) {
            for (const layoutCluster of band.layoutClusters) {
                if (bandsRect.left === undefined || layoutCluster.rect.left < bandsRect.left) {
                    bandsRect.left = layoutCluster.rect.left;
                }
                if (bandsRect.right === undefined || layoutCluster.rect.right > bandsRect.right) {
                    bandsRect.right = layoutCluster.rect.right;
                }
            }
        }
        bandsRect.left ??= rect.left;
        bandsRect.right ??= rect.right;
        layoutBlock.padding = getContainerPadding(bandsRect, rect);
        return layoutBlock;
    }

    computeLayoutBlocks() {
        const elementToBlocks = this.getLayoutToBlocks();
        const filter = this.getLayoutFilter();
        const treeWalker = this.createReferenceTreeWalker(filter);
        let el = treeWalker.root;
        filter(el);
        do {
            const layoutClusters = this.getLayoutToClusters().get(el);
            const bands = this.computeLayoutBands(layoutClusters);
            const layoutBlock = this.computeLayoutBlock(el, bands);
            elementToBlocks.set(el, layoutBlock);
        } while ((el = treeWalker.nextNode()));
    }

    onUpdateLayoutDimensions(layoutDimensions) {
        this.layoutDimensions = layoutDimensions;
    }
}

registry.category("mail-html-conversion-plugins").add(ResponsivePlugin.id, ResponsivePlugin);
