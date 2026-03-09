import { useRef } from "@web/owl2/utils";
import { Component } from "@odoo/owl";
import { useChildRef } from "@web/core/utils/hooks";
import {
    basicContainerBuilderComponentProps,
    useActionInfo,
    useBuilderComponent,
    useInputBuilderComponent,
    useInputDebouncedCommit,
    useBuilderNumberInputUnits,
} from "../utils";
import { BuilderComponent } from "./builder_component";
import { BuilderNumberInputBase } from "./builder_number_input_base";
import { textInputBasePassthroughProps } from "./builder_input_base";
import { pick } from "@web/core/utils/objects";

export class BuilderRange extends Component {
    static template = "html_builder.BuilderRange";
    static props = {
        ...basicContainerBuilderComponentProps,
        min: { type: Number, optional: true },
        max: { type: Number, optional: true },
        step: { type: Number, optional: true },
        default: { type: Number, optional: true },
        displayRangeValue: { type: Boolean, optional: true },
        computedOutput: { type: Function, optional: true },
        unit: { type: String, optional: true },
        saveUnit: { type: String, optional: true },
        applyWithUnit: { type: Boolean, optional: true },
        withNumberInput: { type: Boolean, optional: true },
        displayRatioValue: { type: Boolean, optional: true },
    };
    static defaultProps = {
        ...BuilderComponent.defaultProps,
        min: 0,
        max: 100,
        step: 1,
        default: 0,
        displayRangeValue: false,
        applyWithUnit: true,
        withNumberInput: false,
        displayRatioValue: false,
    };
    static components = { BuilderComponent, BuilderNumberInputBase };

    setup() {
        if (this.props.saveUnit && !this.props.unit) {
            throw new Error("'unit' must be defined to use the 'saveUnit' props");
        }

        if (this.props.displayRatioValue && !this.props.withNumberInput) {
            throw new Error(
                "'withNumberInput' must be enabled to use the 'displayRatioValue' prop"
            );
        }

        if (this.props.withNumberInput) {
            this.inputRefNumber = useChildRef();
            this.debouncedCommitNumberValue = useInputDebouncedCommit(this.inputRefNumber);
        }

        const { formatRawValue, parseDisplayValue, clampValue } = useBuilderNumberInputUnits();
        this.formatRawValue = formatRawValue;
        this.parseDisplayValue = parseDisplayValue;
        this.clampValue = clampValue;

        this.info = useActionInfo();
        useBuilderComponent();
        const { state, commit, preview } = useInputBuilderComponent({
            id: this.props.id,
            formatRawValue: this.formatRawValue.bind(this),
            parseDisplayValue: this.parseDisplayValue.bind(this),
        });

        this.inputRefRange = useRef("inputRefRange");
        this.debouncedCommitRangeValue = useInputDebouncedCommit(this.inputRefRange);

        this.commit = commit;
        this.preview = (value) => {
            if (this.props.withNumberInput) {
                // Syncronize the values of range and text inputs during preview
                this.inputRefNumber.el.value = this.props.displayRatioValue
                    ? this.toRatio(value)
                    : value;
                this.inputRefRange.el.value = value;
                this.state.value = this.parseDisplayValue(value);
            }
            return preview(value);
        };
        this.state = state;
    }

    toRatio(value) {
        if (!this.props.displayRatioValue) {
            return value;
        }
        const inputValueAsNumber = Number(value);
        const ratio = ((inputValueAsNumber - this.min) / (this.max - this.min)) * 100;
        return Number(ratio.toFixed(2));
    }

    toValue(value) {
        if (!this.props.displayRatioValue) {
            return String(value);
        }
        const inputValueAsNumber = Number(value);
        const originalValue = (inputValueAsNumber / 100) * (this.max - this.min) + this.min;
        return String(originalValue.toFixed(2));
    }

    onChangeRange(e) {
        const normalizedDisplayValue = this.commit(e.target.value);
        e.target.value = normalizedDisplayValue;
    }

    onInputRange(e) {
        this.preview(e.target.value);
        if (this.props.displayRangeValue) {
            this.state.value = this.parseDisplayValue(e.target.value);
        }
    }

    onKeydownRange(e) {
        if (!["ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"].includes(e.key)) {
            return;
        }
        e.preventDefault();
        let value = parseFloat(e.target.value);
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            value = Math.max(this.min, value - this.props.step);
        } else {
            value = Math.min(this.max, value + this.props.step);
        }
        e.target.value = value;
        this.onInputRange(e);
        this.debouncedCommitRangeValue();
    }

    onKeydownNumber() {
        this.debouncedCommitNumberValue();
    }

    clampValueForInput(value) {
        // When displayRatioValue is true, the input displays ratioed values. So we
        // simply clamp to that range. When false, use the original clampValue.
        if (this.props.displayRatioValue) {
            return Math.min(100, Math.max(0, value));
        }
        return this.clampValue(value);
    }

    onPreviewValue(value) {
        if (!value) {
            return;
        }
        const originalValue = this.toValue(parseFloat(value));
        this.preview(originalValue);
    }

    onCommitValue(value) {
        const originalValue = this.toValue(parseFloat(value || this.toRatio(this.min)));
        const committedValue = this.commit(originalValue);
        return this.toRatio(committedValue);
    }

    get inputValueRange() {
        return this.state.value ? this.formatRawValue(this.state.value) : "0";
    }

    get displayValueRange() {
        let value = this.inputValueRange;
        if (this.props.computedOutput) {
            value = this.props.computedOutput(value);
        } else if (this.props.unit) {
            value = `${value}${this.props.unit}`;
        }
        return value;
    }

    get displayValueNumber() {
        return this.formatRawValue(this.toRatio(this.state.value)).toString();
    }

    get className() {
        const baseClasses = "p-0 border-0";
        return this.props.min > this.props.max ? `${baseClasses} o_we_inverted_range` : baseClasses;
    }

    get min() {
        return this.props.min > this.props.max ? this.props.max : this.props.min;
    }

    get max() {
        return this.props.min > this.props.max ? this.props.min : this.props.max;
    }

    get textInputBaseProps() {
        return pick(this.props, ...Object.keys(textInputBasePassthroughProps));
    }

    get step() {
        return this.props.displayRatioValue
            ? (this.props.step / (this.max - this.min)) * 100
            : this.props.step;
    }
}
