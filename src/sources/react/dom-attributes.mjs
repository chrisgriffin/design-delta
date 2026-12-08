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
 * Two steps, matching what the DOM does with the name React hands it:
 *
 * 1. The table: every name React renames on the way to the DOM (its own
 *    `getAttributeAlias` list for SVG and XML, plus the HTML props whose DOM
 *    name is not just their lower-case form, `htmlFor` -> `for`).
 * 2. A name the table does not hold reaches `setAttribute` as written. On an
 *    HTML element attribute names are case-insensitive and the DOM records
 *    them lower-cased (`imageSrcSet` -> `imagesrcset`, `autoCorrect`,
 *    `radioGroup`, …), so it is lower-cased; on an SVG element the DOM keeps
 *    the case (`viewBox`, `preserveAspectRatio`), so it passes through.
 *    `aria-*` and `data-*` follow the same rule (`data-testState` is
 *    `data-teststate` on a `div`, kept on an SVG element). React's own props
 *    (`onClick`, `defaultValue`) are not attributes at all, so they pass
 *    through on either.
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
  // SVG attributes, hyphenated in the DOM: React's own alias list
  accentHeight: "accent-height",
  alignmentBaseline: "alignment-baseline",
  arabicForm: "arabic-form",
  baselineShift: "baseline-shift",
  capHeight: "cap-height",
  clipPath: "clip-path",
  clipRule: "clip-rule",
  colorInterpolation: "color-interpolation",
  colorInterpolationFilters: "color-interpolation-filters",
  colorProfile: "color-profile",
  colorRendering: "color-rendering",
  dominantBaseline: "dominant-baseline",
  enableBackground: "enable-background",
  fillOpacity: "fill-opacity",
  fillRule: "fill-rule",
  floodColor: "flood-color",
  floodOpacity: "flood-opacity",
  fontFamily: "font-family",
  fontSize: "font-size",
  fontSizeAdjust: "font-size-adjust",
  fontStretch: "font-stretch",
  fontStyle: "font-style",
  fontVariant: "font-variant",
  fontWeight: "font-weight",
  glyphName: "glyph-name",
  glyphOrientationHorizontal: "glyph-orientation-horizontal",
  glyphOrientationVertical: "glyph-orientation-vertical",
  horizAdvX: "horiz-adv-x",
  horizOriginX: "horiz-origin-x",
  imageRendering: "image-rendering",
  letterSpacing: "letter-spacing",
  lightingColor: "lighting-color",
  markerEnd: "marker-end",
  markerMid: "marker-mid",
  markerStart: "marker-start",
  overlinePosition: "overline-position",
  overlineThickness: "overline-thickness",
  paintOrder: "paint-order",
  panose1: "panose-1",
  pointerEvents: "pointer-events",
  renderingIntent: "rendering-intent",
  shapeRendering: "shape-rendering",
  stopColor: "stop-color",
  stopOpacity: "stop-opacity",
  strikethroughPosition: "strikethrough-position",
  strikethroughThickness: "strikethrough-thickness",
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
  underlinePosition: "underline-position",
  underlineThickness: "underline-thickness",
  unicodeBidi: "unicode-bidi",
  unicodeRange: "unicode-range",
  unitsPerEm: "units-per-em",
  vAlphabetic: "v-alphabetic",
  vHanging: "v-hanging",
  vIdeographic: "v-ideographic",
  vMathematical: "v-mathematical",
  vectorEffect: "vector-effect",
  vertAdvY: "vert-adv-y",
  vertOriginX: "vert-origin-x",
  vertOriginY: "vert-origin-y",
  wordSpacing: "word-spacing",
  writingMode: "writing-mode",
  xHeight: "x-height",
  // XML-namespaced attributes, colon-separated in the DOM
  xlinkActuate: "xlink:actuate",
  xlinkArcrole: "xlink:arcrole",
  xlinkHref: "xlink:href",
  xlinkRole: "xlink:role",
  xlinkShow: "xlink:show",
  xlinkTitle: "xlink:title",
  xlinkType: "xlink:type",
  xmlBase: "xml:base",
  xmlLang: "xml:lang",
  xmlSpace: "xml:space",
  xmlnsXlink: "xmlns:xlink",
})

/**
 * @param {string} name an attribute as written in JSX
 * @param {{svg?: boolean}} [where] whether the element is in the SVG namespace
 * @returns {string} its DOM name
 */
export function domAttributeName(name, { svg = false } = {}) {
  if (Object.hasOwn(REACT_TO_DOM, name)) return REACT_TO_DOM[name]
  if (svg || isReactOnlyProp(name)) return name
  return name.toLowerCase()
}

// Props React consumes itself and never writes as an attribute: event
// handlers (`onClick` becomes a listener) and its own controls. Not DOM
// attributes in either namespace, they keep the spelling they were written in.
const REACT_ONLY_PROPS = new Set([
  "dangerouslySetInnerHTML",
  "defaultChecked",
  "defaultValue",
  "suppressContentEditableWarning",
  "suppressHydrationWarning",
])

function isReactOnlyProp(name) {
  return /^on[A-Z]/.test(name) || REACT_ONLY_PROPS.has(name)
}

// Tags that name an SVG element and no HTML one. An element whose namespace
// its ancestors do not settle (a component's root, a child passed to a
// component) is SVG when its tag is one of these; `a`, `title`, `script` and
// `style` exist in both and are read as HTML unless an `<svg>` encloses them.
const SVG_ONLY_TAGS = new Set([
  "animate",
  "animateMotion",
  "animateTransform",
  "circle",
  "clipPath",
  "defs",
  "desc",
  "ellipse",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feConvolveMatrix",
  "feDiffuseLighting",
  "feDisplacementMap",
  "feDistantLight",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feImage",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "fePointLight",
  "feSpecularLighting",
  "feSpotLight",
  "feTile",
  "feTurbulence",
  "filter",
  "foreignObject",
  "g",
  "image",
  "line",
  "linearGradient",
  "marker",
  "mask",
  "metadata",
  "mpath",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialGradient",
  "rect",
  "set",
  "stop",
  "svg",
  "switch",
  "symbol",
  "text",
  "textPath",
  "tspan",
  "use",
  "view",
])

/**
 * The namespace an element is in, as the DOM decides it: `<svg>` opens SVG,
 * its descendants stay in it, and `<foreignObject>`'s children return to HTML.
 *
 * @param {string} tag the element's tag
 * @param {"svg"|"html"|undefined} parent the namespace its children inherit,
 *   or undefined when no enclosing element settles it
 * @returns {{svg: boolean, children: "svg"|"html"}}
 */
export function elementNamespace(tag, parent) {
  const svg =
    tag === "svg" ||
    (parent === undefined ? SVG_ONLY_TAGS.has(tag) : parent === "svg")
  return { svg, children: svg && tag !== "foreignObject" ? "svg" : "html" }
}
