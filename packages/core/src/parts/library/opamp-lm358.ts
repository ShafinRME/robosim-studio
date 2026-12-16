/** LM358-type op-amp macro-model (ADR 018 §3): A₀ 10⁵, GBW 1 MHz, output V− + 0.02 V … V+ − 1.5 V. */
import { opampPart } from "../opamp-part";

export default opampPart("lm358");
