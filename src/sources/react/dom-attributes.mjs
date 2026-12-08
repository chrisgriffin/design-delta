/**
 * dom-attributes.mjs — the DOM name of an attribute React spells its own way
 * (issue #132).
 *
 * A census node's `attributes` are DOM attributes, and contracts and docs
 * write them as the DOM does: `for`, `tabindex`, `aria-label`. React's props
 * for the same attributes are camelCased (`htmlFor`, `tabIndex`), so
 * recording the JSX spelling made a correct contract report `for` as missing.
 * This adapter is the one place allowed to know React's spelling, so the
 * translation lives here and the census carries DOM names only.
 *
 * Stated as a table, not a rule: `viewBox` and `preserveAspectRatio` are
 * camelCase in the DOM too, so lower-casing every camelCase name would break
 * the SVG attributes that were right already. A name not in the table is
 * already its DOM name (`aria-*`, `data-*`, `role`, `type`, …) and passes
 * through unchanged.
 */

const REACT_TO_DOM = Object.freeze({
  // HTML
  acceptCharset: "accept-charset",
  accessKey: "accesskey",
  allowFullScreen: "allowfullscreen",
  autoCapitalize: "autocapitalize",
  autoComplete: "autocomplete",
  autoFocus: "autofocus",
  autoPlay: "autoplay",
  cellPadding: "cellpadding",
  cellSpacing: "cellspacing",
  charSet: "charset",
  className: "class",
  colSpan: "colspan",
  contentEditable: "contenteditable",
  contextMenu: "contextmenu",
  controlsList: "controlslist",
  crossOrigin: "crossorigin",
  dateTime: "datetime",
  encType: "enctype",
  enterKeyHint: "enterkeyhint",
  fetchPriority: "fetchpriority",
  formAction: "formaction",
  formEncType: "formenctype",
  formMethod: "formmethod",
  formNoValidate: "formnovalidate",
  formTarget: "formtarget",
  frameBorder: "frameborder",
  hrefLang: "hreflang",
  htmlFor: "for",
  httpEquiv: "http-equiv",
  inputMode: "inputmode",
  itemID: "itemid",
  itemProp: "itemprop",
  itemRef: "itemref",
  itemScope: "itemscope",
  itemType: "itemtype",
  marginHeight: "marginheight",
  marginWidth: "marginwidth",
  maxLength: "maxlength",
  minLength: "minlength",
  noModule: "nomodule",
  noValidate: "novalidate",
  playsInline: "playsinline",
  popoverTarget: "popovertarget",
  popoverTargetAction: "popovertargetaction",
  readOnly: "readonly",
  referrerPolicy: "referrerpolicy",
  rowSpan: "rowspan",
  spellCheck: "spellcheck",
  srcDoc: "srcdoc",
  srcLang: "srclang",
  srcSet: "srcset",
  tabIndex: "tabindex",
  useMap: "usemap",
  // SVG presentation attributes, hyphenated in the DOM
  alignmentBaseline: "alignment-baseline",
  baselineShift: "baseline-shift",
  clipPath: "clip-path",
  clipRule: "clip-rule",
  colorInterpolation: "color-interpolation",
  colorInterpolationFilters: "color-interpolation-filters",
  dominantBaseline: "dominant-baseline",
  fillOpacity: "fill-opacity",
  fillRule: "fill-rule",
  floodColor: "flood-color",
  floodOpacity: "flood-opacity",
  fontFamily: "font-family",
  fontSize: "font-size",
  fontStyle: "font-style",
  fontWeight: "font-weight",
  imageRendering: "image-rendering",
  letterSpacing: "letter-spacing",
  lightingColor: "lighting-color",
  markerEnd: "marker-end",
  markerMid: "marker-mid",
  markerStart: "marker-start",
  paintOrder: "paint-order",
  pointerEvents: "pointer-events",
  shapeRendering: "shape-rendering",
  stopColor: "stop-color",
  stopOpacity: "stop-opacity",
  strokeDasharray: "stroke-dasharray",
  strokeDashoffset: "stroke-dashoffset",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
  strokeMiterlimit: "stroke-miterlimit",
  strokeOpacity: "stroke-opacity",
  strokeWidth: "stroke-width",
  textAnchor: "text-anchor",
  textDecoration: "text-decoration",
  textRendering: "text-rendering",
  transformOrigin: "transform-origin",
  vectorEffect: "vector-effect",
  wordSpacing: "word-spacing",
  writingMode: "writing-mode",
  xlinkHref: "xlink:href",
  xmlLang: "xml:lang",
  xmlSpace: "xml:space",
})

/**
 * @param {string} name an attribute as written in JSX
 * @returns {string} its DOM name
 */
export function domAttributeName(name) {
  return Object.hasOwn(REACT_TO_DOM, name) ? REACT_TO_DOM[name] : name
}
