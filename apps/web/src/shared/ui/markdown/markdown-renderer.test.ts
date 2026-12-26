// cspell:words Njcmlwd mglyph includegraphics -- hostile input.
// First: DOMPurify keeps the iterator it finds when it is loaded.
import './sound-dom.test-support';

import katex from 'katex';
import { describe, expect, it } from 'vitest';

import { type MarkdownOptions, MarkdownRenderer } from './markdown-renderer';

const page = { origin: 'https://site.test', href: 'https://site.test/classroom/material?id=1' };

function draw(source: string, options: Partial<MarkdownOptions> = {}) {
  const renderer = new MarkdownRenderer(page, {
    isOwn: false,
    tex: katex,
    pictureLabel: (alt, host) => `Show ${alt} from ${host}`,
    ...options,
  });
  const box = document.createElement('div');
  box.append(renderer.render(source));
  return box;
}

const all = (box: Element) => [...box.querySelectorAll('*')];

/** Nothing that runs, loads by itself or leaves the note. */
function expectHarmless(box: Element) {
  expect(
    box.querySelector(
      'script, style, iframe, object, embed, link, meta, base, form, input, button, video, audio, source, picture, dialog',
    ),
  ).toBeNull();
  for (const element of all(box)) {
    for (const { name, value } of element.attributes) {
      expect(name.startsWith('on'), name).toBe(false);
      expect(value.replaceAll(/\s/g, '').toLowerCase().startsWith('javascript:'), value).toBe(false);
      if (['href', 'src', 'xlink:href'].includes(name)) expect(value.startsWith('data:text'), value).toBe(false);
    }
  }
}

describe('MarkdownRenderer, as the old app', () => {
  it('draws headings, lists and line breaks', () => {
    const box = draw('# Title\n\n- one\n- two\n\nfirst\nsecond');
    expect(box.querySelector('h1')?.textContent).toBe('Title');
    expect(box.querySelectorAll('li')).toHaveLength(2);
    expect(box.querySelector(':scope p br')).not.toBeNull();
  });

  it('draws maths in a line and on its own', () => {
    const box = draw('A $x^2$ here.\n\n$$\ny = 1\n$$\n\nand $$z$$ inside');
    expect(box.querySelectorAll('.katex')).toHaveLength(3);
    expect(box.querySelectorAll(':scope .math-block .katex-display')).toHaveLength(1);
    expect(box.querySelector('[data-mx]')).toBeNull();
  });

  it('leaves money alone', () => {
    const box = draw('It costs $5 and $10 today.');
    expect(box.querySelector('.katex')).toBeNull();
    expect(box.textContent).toContain('$5 and $10');
  });

  it('shows the source of a formula while the maths is not there yet', () => {
    const box = draw('$<b>x$', { tex: undefined });
    expect(box.querySelector('code')?.textContent).toBe('<b>x');
    expect(box.querySelector('b')).toBeNull();
  });

  it('says whether there is maths to load', () => {
    expect(MarkdownRenderer.hasMaths('a $x$')).toBe(true);
    expect(MarkdownRenderer.hasMaths('a b')).toBe(false);
  });

  it('opens outside links in a new tab that cannot reach back', () => {
    const source = '[a](https://x.test) [b](//y.test) [c](/subjects)';
    const [out, protocol, near] = draw(source, { isOwn: true }).querySelectorAll('a');
    for (const link of [out, protocol]) {
      expect(link?.getAttribute('target')).toBe('_blank');
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(near?.getAttribute('target')).toBeNull();
  });
});

const HOSTILE = [
  '<script>alert(1)</script>',
  '<img src=x onerror="alert(1)">',
  '<a href="javascript:alert(1)">a</a>',
  '<a href="  JaVaScRiPt:alert(1)">b</a>',
  '[c](javascript:alert(1))',
  '[d](data:text/html;base64,PHNjcmlwdD4=)',
  '<a href="data:text/html,x">e</a>',
  '<iframe srcdoc="<p>x</p>"></iframe>',
  '<object data="https://x.test"></object>',
  '<form action="https://x.test"><input name=a><button>go</button></form>',
  '<svg onload="alert(1)"><script>alert(2)</script></svg>',
  '<svg><a xlink:href="javascript:alert(1)"><text>t</text></a></svg>',
  '<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>',
  '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
  '<style>body{display:none}</style>',
  '<meta http-equiv="refresh" content="0;url=https://x.test">',
  '<base href="https://x.test/">',
  '<dialog open>over</dialog>',
  '![$\\text{" onerror="alert(1)}$](x.png)',
  '<div data-mx="0"></div>',
  '<a href="https://x.test" ping="https://y.test">p</a>',
].join('\n\n');

const t = 'https://tracker.example';
const rect = (paint: string) => `<svg><rect width="5" height="5" ${paint}/></svg>`;

describe('MarkdownRenderer, hostile notes', () => {
  it.each([false, true])('runs nothing (own writing: %s)', (isOwn) => {
    const box = draw(HOSTILE, { isOwn });
    expectHarmless(box);
    expect(box.querySelector('[ping]')).toBeNull();
  });

  const COVER =
    '<div id="main" class="fixed inset-0" name="x" style="position:fixed;inset:0;z-index:99" data-on data-shell role="alert" tabindex="1">over</div>';

  it('takes style, class, id, name and the like from what somebody else wrote', () => {
    const element = draw(COVER).querySelector('div');
    expect(element?.textContent).toBe('over');
    expect([...(element?.attributes ?? [])]).toEqual([]);
  });

  it('keeps them in the reader’s own writing, but lets no style load anything', () => {
    const box = draw(
      `${COVER}\n\n<p style="background:url(https://t.test/a.png)">a</p>\n\n<p style="background:u\\72l(x)">b</p>`,
      { isOwn: true },
    );
    expect(box.querySelector('#main')?.getAttribute('style')).toContain('position:fixed');
    expect([...box.querySelectorAll('p')].map((p) => p.getAttribute('style'))).toEqual([null, null]);
  });

  it.each([false, true])('fetches nothing from elsewhere by itself (own writing: %s)', (isOwn) => {
    const box = draw(
      [
        `![one](${t}/md.png)`,
        '<img src="//tracker.example/protocol.png" alt="two">',
        `<img src="x.png" srcset="${t}/srcset.png 2x">`,
        `<table background="${t}/table.png"><tr><td background="${t}/cell.png">cell</td></tr></table>`,
        `<video src="${t}/v.mp4" poster="${t}/p.png"></video><audio src="${t}/a.mp3"></audio>`,
        `<picture><source srcset="${t}/s.png"><img src="y.png"></picture>`,
        `<svg><image href="${t}/svg.png"/><feImage href="${t}/f.png"/><rect fill="url(${t}/r.svg#a)" filter="url(${t}/q)"/></svg>`,
        '![own](data:image/png;base64,iVBORw0KGgo=)',
      ].join('\n\n'),
      { isOwn },
    );
    const loads = all(box).flatMap((element) =>
      [...element.attributes].filter(
        ({ name, value }) => !name.startsWith('data-') && value.includes('tracker.example'),
      ),
    );
    expect(loads).toEqual([]);
    expect(box.querySelectorAll('[data-remote-img]')).toHaveLength(2);
    expect(box.querySelectorAll('img[src^="data:"]')).toHaveLength(1);
    expect(box.querySelector('[data-remote-img]')?.textContent).toBe('Show one from tracker.example');
  });

  it.each([false, true])('lets no drawing paint from elsewhere, however it is spelled (own: %s)', (isOwn) => {
    const escaped = `u\\72l(${t}/a.svg#a)`;
    const box = draw(
      [
        rect(`mask="image-set('${t}/1.png' 1x)"`),
        rect(`mask="${escaped}"`),
        rect(`fill="${escaped}" stroke="${escaped}" filter="${escaped}" clip-path="${escaped}" cursor="${escaped}"`),
        rect(`marker-start="${escaped}" marker-mid="${escaped}" marker-end="${escaped}" marker="${escaped}"`),
        `<svg mask="image-set('${t}/2.png' 1x)"></svg>`,
        rect(`fill="url(#a) url(${t}/b)"`),
      ].join('\n\n'),
      { isOwn },
    );
    expect(box.getHTML()).not.toContain('tracker.example');
  });

  it('keeps plain colours, keywords and a paint of the drawing’s own', () => {
    const plain = [
      'fill="#f00" stroke="none"',
      'fill="currentColor" stroke="rgb(1, 2, 3)"',
      'fill="url(#gradient)" marker-end="url(#tip)"',
      'fill="hsl(10 20% 30% / 0.5)" stroke="red"',
    ];
    const box = draw(plain.map((paint) => rect(paint)).join('\n\n'));
    expect([...box.querySelectorAll('rect')].map((element) => element.attributes.length)).toEqual([4, 4, 4, 4]);
  });

  it('lets somebody else’s note press, name and announce nothing on the page', () => {
    const box = draw(
      [
        '<label for="_r_1_">Read the answer</label>',
        '<p aria-owns="_r_1_" aria-live="assertive" aria-label="Session ended" aria-hidden="true">p</p>',
        '<output for="x">Session ended</output>',
        '<textarea placeholder="Your password">t</textarea><select><option>o</option></select>',
        '<fieldset><legend>l</legend></fieldset><progress></progress><meter></meter>',
        '<nav>n</nav><main>m</main><header>h</header><footer>f</footer><aside>a</aside><search>s</search>',
        '<section title="Sign in">s</section><article title="x">a</article>',
        '<map name="m"><area href="https://x.test"></map><img usemap="#m" src="a.png">',
        '<div popover autofocus contenteditable="true">d</div>',
      ].join('\n\n'),
    );
    expect(
      box.querySelector(
        'label, output, textarea, select, option, fieldset, legend, progress, meter, nav, main, header, footer, aside, search, section, article, map, area',
      ),
    ).toBeNull();
    const names = all(box).flatMap((element) => element.getAttributeNames());
    expect(names.filter((name) => /^(?:aria-|for$|usemap|popover|autofocus|contenteditable)/.test(name))).toEqual([]);
    expect(box.textContent).toContain('Read the answer');
  });

  it('keeps only https links in somebody else’s note, and writes the others as text', () => {
    const source =
      '[a](http://x.test) [b](mailto:a@b.c) [c](#main) [**d**](?id=2) [e](/settings) <a href="ftp://x.test">f</a> ' +
      '[g](//y.test) <svg><a xlink:href="/settings"><text>h</text></a></svg> [ok](https://x.test)';
    const box = draw(source);
    expect([...box.querySelectorAll('a')].map((link) => link.textContent)).toEqual(['ok']);
    expect(box.textContent.replaceAll(/\s+/g, ' ').trim()).toBe('a b c d e f g h ok');
    expect(box.querySelector('strong')?.textContent).toBe('d');
    expect(draw(source, { isOwn: true }).querySelectorAll('a')).toHaveLength(9);
  });

  it('keeps maths from linking, loading or covering the page', () => {
    const box = draw(
      String.raw`$\href{javascript:alert(1)}{a}$ $\url{https://x.test}$ $\includegraphics{https://t.test/a.png}$ ` +
        String.raw`$\htmlStyle{position:fixed}{b}$ $\htmlClass{fixed}{c}$ $\rule{900em}{900em}$ $\def\a{\a\a}\a$`,
    );
    expect(box.querySelector('a, img, [href], .fixed')).toBeNull();
    const styles = all(box).map((element) => element.getAttribute('style') ?? '');
    expect(styles.filter((style) => /position:\s*fixed|900em/.test(style))).toEqual([]);
  });

  it('shows the picture that is asked for, and no other', () => {
    const box = draw('![a](https://t.test/1.png) ![b](https://t.test/2.png) ![c](https://t.test/3.png)');
    document.body.append(box);
    const [first, second] = box.querySelectorAll<HTMLElement>('[data-remote-img]');
    expect(first?.getAttribute('role')).toBe('button');
    expect(first?.tabIndex).toBe(0);
    first?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect([...box.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(['https://t.test/1.png']);
    expect(box.querySelector('img')?.referrerPolicy).toBe('no-referrer');
    expect(document.activeElement).toBe(box.querySelector('img'));
    second?.click();
    expect(box.querySelectorAll('img')).toHaveLength(2);
    expect(box.querySelectorAll('[data-remote-img]')).toHaveLength(1);
    box.remove();
  });
});
