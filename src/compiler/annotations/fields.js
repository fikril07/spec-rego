// Reading one METADATA block's YAML into an annotation object: the fields
// OPA knows (title, description, authors, organizations, related
// resources, schemas, custom, scope, entrypoint), each with yaml.v3's
// decoding into its Go type, and the annotation errors for a field of the
// wrong shape. Unknown fields are ignored.

import { CODES, regoError } from '../../core/errors.js';
import { parseYaml, YamlError } from './yaml.js';

const parseError = (message) => regoError(CODES.parse, message);

function scalarText(node) {
  // yaml.v3 decoding a scalar into a string keeps its written form.
  if (node.kind !== 'scalar') throw parseError('yaml: cannot unmarshal into string');
  if (node.tag === 'null') return '';
  return node.tag === 'str' ? String(node.value) : node.raw;
}

function boolField(node) {
  if (node.kind !== 'scalar') throw parseError('yaml: cannot unmarshal into bool');
  if (node.tag === 'null') return false;
  if (node.tag === 'bool') return node.value;
  if (node.tag === 'str') {
    // yaml.v3's bool decoder also takes the YAML 1.1 spellings.
    const words = {
      y: true, Y: true, yes: true, Yes: true, YES: true, n: false, N: false,
      no: false, No: false, NO: false, on: true, On: true, ON: true,
      off: false, Off: false, OFF: false,
    };
    if (node.value in words) return words[node.value];
  }
  throw parseError('yaml: cannot unmarshal into bool');
}

function seqField(node, what) {
  if (node.kind === 'scalar' && node.tag === 'null') return [];
  if (node.kind !== 'seq') throw parseError(`yaml: cannot unmarshal into ${what}`);
  return node.items;
}

function mapEntries(node) {
  const out = new Map();
  for (const [key, value] of node.entries) {
    if (key.kind === 'scalar') out.set(scalarText(key), value);
  }
  return out;
}

function authorOf(item) {
  if (item.kind === 'scalar') {
    if (item.tag !== 'str') throw parseError('invalid author definition: invalid value type, must be string or map');
    if (item.value === '') throw parseError('invalid author definition: author is an empty string');
    const m = /^(.*?)\s*<([^<>]*)>\s*$/.exec(item.value);
    if (m === null) return { name: item.value.trim() };
    const author = {};
    if (m[1].trim() !== '') author.name = m[1].trim();
    if (m[2].trim() !== '') author.email = m[2].trim();
    return author;
  }
  if (item.kind !== 'map') throw parseError('invalid author definition: invalid value type, must be string or map');
  const fields = mapEntries(item);
  const author = {};
  for (const name of ['name', 'email']) {
    const value = fields.get(name);
    if (value?.kind === 'scalar' && value.tag === 'str' && value.value !== '') author[name] = value.value;
  }
  if (Object.keys(author).length === 0) {
    throw parseError("invalid author definition: 'name' and/or 'email' values required in object");
  }
  return author;
}

function relatedOf(item) {
  if (item.kind === 'scalar') {
    if (item.tag !== 'str') throw parseError('invalid related-resource definition: invalid value type, must be string or map');
    if (item.value === '') throw parseError('invalid related-resource definition: ref URL may not be empty string');
    return { ref: item.value };
  }
  if (item.kind !== 'map') throw parseError('invalid related-resource definition: invalid value type, must be string or map');
  const fields = mapEntries(item);
  const ref = fields.get('ref');
  if (ref?.kind !== 'scalar' || ref.tag !== 'str' || ref.value === '') {
    throw parseError("invalid related-resource definition: 'ref' value required in object");
  }
  const related = { ref: ref.value };
  const description = fields.get('description');
  if (description?.kind === 'scalar' && description.tag === 'str' && description.value !== '') {
    related.description = description.value;
  }
  return related;
}

// A document or schema reference as its path of segments: data.foo,
// input["a b"], schema.x[1]. Anything else is not a reference.
function refPath(text) {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)((?:\.[A-Za-z_][A-Za-z0-9_]*|\[(?:"(?:[^"\\]|\\.)*"|[0-9]+)\])*)$/.exec(text);
  if (m === null) return null;
  const path = [m[1]];
  for (const seg of m[2].matchAll(/\.([A-Za-z_][A-Za-z0-9_]*)|\[("(?:[^"\\]|\\.)*"|[0-9]+)\]/g)) {
    if (seg[1] !== undefined) path.push(seg[1]);
    else if (seg[2].startsWith('"')) {
      try { path.push(JSON.parse(seg[2])); } catch { return null; }
    } else path.push(seg[2]);
  }
  return path;
}

// A YAML node as a plain JSON-like value (custom maps, schema definitions):
// mapping keys become strings, timestamps their RFC 3339 text.
function plainValue(node, what = 'custom') {
  if (node.kind === 'scalar') {
    if (node.tag === 'null') return null;
    if (node.tag === 'int' || node.tag === 'float' || node.tag === 'bool') return node.value;
    if (node.tag === 'timestamp' && /[-+](\d{2}):\d{2}$/.test(node.value)
      && Number(/[-+](\d{2}):\d{2}$/.exec(node.value)[1]) > 23) {
      // Go's time.Time refuses to marshal a zone offset past 23 hours.
      throw regoError(CODES.compile,
        `invalid ${what} annotation ast: interface conversion: json: error calling `
        + 'MarshalJSON for type *time.Time: timezone hour outside of range [0,23]');
    }
    return String(node.value);
  }
  if (node.kind === 'seq') return node.items.map((item) => plainValue(item, what));
  const out = {};
  for (const [key, value] of node.entries) {
    if (key.kind !== 'scalar') throw parseError('yaml: cannot unmarshal into string');
    if (key.tag === 'null') continue;
    out[scalarText(key)] = plainValue(value, what);
  }
  return out;
}

function schemaOf(item) {
  if (item.kind !== 'map' || item.entries.length === 0) throw parseError('invalid document reference');
  const [key, value] = item.entries[0];
  if (key.kind !== 'scalar') throw parseError('invalid document reference');
  const path = refPath(scalarText(key));
  if (path === null || (path[0] !== 'data' && path[0] !== 'input')) {
    throw parseError('invalid document reference');
  }
  if (value.kind === 'map') return { definition: plainValue(value, 'schema'), path };
  if (value.kind === 'scalar' && value.tag === 'str') {
    const schema = refPath(value.value);
    if (schema === null || schema[0] !== 'schema') throw parseError('invalid schema reference');
    return { path, schema };
  }
  throw parseError(`invalid schema declaration for path "${scalarText(key)}"`);
}

function listFields(fields, annotation) {
  if (fields.has('authors')) {
    const authors = seqField(fields.get('authors'), '[]interface {}').map(authorOf);
    if (authors.length > 0) annotation.authors = authors;
  }
  if (fields.has('organizations')) {
    const organizations = seqField(fields.get('organizations'), '[]string')
      .filter((item) => !(item.kind === 'scalar' && item.tag === 'null'))
      .map(scalarText);
    if (organizations.length > 0) annotation.organizations = organizations;
  }
  if (fields.has('related_resources')) {
    const related = seqField(fields.get('related_resources'), '[]interface {}').map(relatedOf);
    if (related.length > 0) annotation.related_resources = related;
  }
  if (fields.has('schemas')) {
    const schemas = seqField(fields.get('schemas'), '[]map[string]interface {}').map(schemaOf);
    if (schemas.length > 0) annotation.schemas = schemas;
  }
  if (fields.has('custom')) {
    const custom = fields.get('custom');
    if (!(custom.kind === 'scalar' && custom.tag === 'null')) {
      if (custom.kind !== 'map') throw parseError('yaml: cannot unmarshal into map[string]interface {}');
      const value = plainValue(custom);
      if (Object.keys(value).length > 0) annotation.custom = value;
    }
  }
}

/** One block's annotation object (without its scope) and raw scope/entrypoint. */
export function readAnnotation(yamlText) {
  let root;
  try {
    root = parseYaml(yamlText);
  } catch (error) {
    if (error instanceof YamlError) throw parseError(`yaml: ${error.message}`);
    throw error;
  }
  if (root.kind === 'scalar' && root.tag === 'null') root = { kind: 'map', entries: [] };
  if (root.kind !== 'map') throw parseError('yaml: cannot unmarshal into ast.rawAnnotation');
  const fields = mapEntries(root);
  const annotation = {};
  const title = fields.has('title') ? scalarText(fields.get('title')) : '';
  if (title !== '') annotation.title = title;
  const description = fields.has('description') ? scalarText(fields.get('description')) : '';
  if (description !== '') annotation.description = description;
  listFields(fields, annotation);
  return {
    annotation,
    scope: fields.has('scope') ? scalarText(fields.get('scope')) : '',
    entrypoint: fields.has('entrypoint') ? boolField(fields.get('entrypoint')) : false,
  };
}
