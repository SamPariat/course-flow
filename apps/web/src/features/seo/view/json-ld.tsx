/** Facts about the page for search engines. A data block, which the content policy does not have to allow. */
export function JsonLd({ text }: { readonly text: string }) {
  // eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- Built from our own catalogue, with every `<` escaped.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: text }} />;
}
