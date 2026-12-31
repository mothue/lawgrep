// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// RDF as plain objects, written out as N-Quads. The terms of Oxigraph each keep a copy in its own
// memory, which never shrinks again: for 27 million quads that took 13 GB.

export interface NamedNode {
  termType: "NamedNode";
  value: string;
}
export interface Literal {
  termType: "Literal";
  value: string;
  datatype: NamedNode;
  language: "";
}
export interface Quad {
  termType: "Quad";
  value: "";
  subject: NamedNode;
  predicate: NamedNode;
  object: NamedNode | Literal;
  graph: NamedNode;
}

export const namedNode = (value: string): NamedNode => ({ termType: "NamedNode", value });
const XSD_STRING = namedNode("http://www.w3.org/2001/XMLSchema#string");
export const literal = (value: string, datatype = XSD_STRING): Literal => ({ termType: "Literal", value, datatype, language: "" });
export const quad = (subject: NamedNode, predicate: NamedNode, object: NamedNode | Literal, graph: NamedNode): Quad => ({ termType: "Quad", value: "", subject, predicate, object, graph });

const SHORT: Record<string, string> = { "\\": "\\\\", '"': '\\"', "\b": "\\b", "\t": "\\t", "\n": "\\n", "\f": "\\f", "\r": "\\r" };
const escape = (text: string) => text.replace(/[\\"\x00-\x1f\x7f]/g, (c) => SHORT[c] ?? `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);

function write(term: NamedNode | Literal) {
  if (term.termType === "NamedNode") return `<${term.value}>`;
  return `"${escape(term.value)}"${term.datatype.value === XSD_STRING.value ? "" : `^^<${term.datatype.value}>`}`;
}

/** Each quad once, sorted, so that the same input always gives the same output */
export const nquadsOf = (quads: Quad[]): string[] =>
  [...new Set(quads.map((q) => `${write(q.subject)} ${write(q.predicate)} ${write(q.object)} ${write(q.graph)} .`))].sort();
