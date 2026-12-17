/**
 * The pure logic behind the index of calls: what a row holds, what rules a
 * call out for a company, the order of a list, and how an undo is seen. The
 * `grants-index` processor, the `grants` subgraph and their tests import
 * these same files.
 */
export * from "./call-row.js";
export * from "./earlier.js";
export * from "./list-calls.js";
export * from "./rule-out.js";
export * from "./source-row.js";
export * from "./undo.js";
