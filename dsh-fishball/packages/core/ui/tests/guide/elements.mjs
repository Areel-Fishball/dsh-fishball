/**
 * Elements for every node the scripted page draws, not only for the ones with a `ref` (dsh-test-support's fake-dom `hostRef`): the guide looks
 * for a DSH's row in the page before the fish makes a friend of it. After each render the drawn tree is copied into the page's own DOM.
 */
export function elementMirror() {
  const own = new Map()
  let dom
  function write(element, props) {
    for (const [name, value] of Object.entries(props)) if (name.startsWith('data-') && value !== undefined && value !== false) element.setAttribute(name, String(value))
  }
  /** The element of `node`; a node with a ref has one already, which the page holds. */
  function elementOf(node, path) {
    if (node.props.ref !== undefined) return dom.elementAt(path, node.tag)
    if (!own.has(path)) own.set(path, dom.createElement(node.tag))
    const element = own.get(path)
    write(element, node.props)
    return element
  }
  return Object.freeze({
    of(pageDom) { dom = pageDom },
    commit(tree, pathOf) {
      const drawn = new Set()
      const place = (node, parent) => {
        if (typeof node === 'string') return
        const path = pathOf(node)
        drawn.add(path)
        const element = elementOf(node, path)
        if (element.parentElement !== parent) parent.append(element)
        for (const child of node.children) place(child, element)
      }
      for (const node of tree) place(node, dom.body)
      for (const [path, element] of own) if (!drawn.has(path)) { element.remove(); own.delete(path) }
    },
  })
}
