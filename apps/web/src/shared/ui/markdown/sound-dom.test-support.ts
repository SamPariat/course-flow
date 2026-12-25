/**
 * DOMPurify reads nodes through the getters of the DOM's base classes, and keeps the functions it finds when it is loaded.
 * happy-dom gets two of these wrong, and DOMPurify then throws away or passes over most of a note. Both are put right as
 * the DOM standard says. Import this before anything that loads DOMPurify.
 */

/** `Node.prototype.nodeName` answers with nothing: the classes below it override it, which only a normal read finds. */
Object.defineProperty(Node.prototype, 'nodeName', {
  configurable: true,
  get(this: Node) {
    for (let at: unknown = Object.getPrototypeOf(this); at !== Node.prototype; at = Object.getPrototypeOf(at)) {
      const own = Object.getOwnPropertyDescriptor(at, 'nodeName');
      if (own?.get !== undefined) return String(own.get.call(this));
    }
    return '';
  },
});

function following(node: Node, root: Node): Node | null {
  if (node.firstChild !== null) return node.firstChild;
  for (let at: Node | null = node; at !== null && at !== root; at = at.parentNode) {
    if (at.nextSibling !== null) return at.nextSibling;
  }
  return null;
}

/** Its node iterator loses its place when the node it stands on is taken out, instead of going on from the one before. */
Object.defineProperty(Object.getPrototypeOf(document), 'createNodeIterator', {
  configurable: true,
  value: (root: Node) => {
    const seen: Node[] = [];
    return {
      nextNode: () => {
        while (seen.length > 0 && !root.contains(seen.at(-1) ?? null)) seen.pop();
        const last = seen.at(-1);
        const next = last === undefined ? root : following(last, root);
        if (next !== null) seen.push(next);
        return next;
      },
    };
  },
});
