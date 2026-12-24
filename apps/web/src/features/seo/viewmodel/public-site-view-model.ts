import { getTranslations } from 'next-intl/server';

import { catalogueViewModel } from '@/features/catalogue/viewmodel/catalogue-view-model';
import { siteConfig } from '@/shared/config/site-config';

import { CrawlerRules } from '../model/crawler-rules';
import { MarkdownDocument } from '../model/markdown-document';
import { type JsonObject, StructuredData } from '../model/structured-data';

interface PublicPage {
  readonly path: string;
  /** Where the Markdown copy is. */
  readonly markdownPath: string;
  readonly title: string;
  readonly description: string;
}

const CARDS = ['plan', 'watch', 'progress', 'time'] as const;
const STEPS = ['add', 'watch', 'replan'] as const;

/** Every page that is open to anyone, and what is said about each to search engines and other readers. */
class PublicSiteViewModel {
  public readonly name = siteConfig.name;
  public readonly origin = siteConfig.origin;
  readonly #data = new StructuredData(siteConfig.origin);

  public robotsRules() {
    return new CrawlerRules().rules();
  }

  public websiteData(description: string): string {
    return this.#write(this.#data.website(this.name, description));
  }

  public courseData(course: Parameters<StructuredData['course']>[0]): string {
    return this.#write(this.#data.course(course));
  }

  public listData(links: Parameters<StructuredData['itemList']>[0]): string {
    return this.#write(this.#data.itemList(links));
  }

  public breadcrumbData(links: Parameters<StructuredData['breadcrumbs']>[0]): string {
    return this.#write(this.#data.breadcrumbs(links));
  }

  #write(data: JsonObject): string {
    return StructuredData.serialise(data);
  }

  public address(path: string): string {
    return new URL(path, siteConfig.origin).href;
  }

  public async pages(): Promise<readonly PublicPage[]> {
    const [site, t] = await Promise.all([getTranslations('site'), getTranslations('catalogue')]);
    const courses = catalogueViewModel.courses();
    return [
      this.#page('/', { title: this.name, description: site('description') }),
      this.#page(catalogueViewModel.address.courses, {
        title: t('coursesTitle'),
        description: t('coursesDescription', { count: courses.length }),
      }),
      ...courses.map(({ href, name, lectureCount, hours, source }) =>
        this.#page(href, {
          title: name,
          description: t('courseDescription', { name, count: lectureCount, hours, source }),
        }),
      ),
      ...catalogueViewModel.syllabi().map(({ href, unitCount, topicCount, subjectName }) =>
        this.#page(href, {
          title: t('syllabusName', { subject: subjectName }),
          description: t('syllabusDescription', { units: unitCount, topics: topicCount, subject: subjectName }),
        }),
      ),
    ];
  }

  public async page(path: string): Promise<PublicPage> {
    const pages = await this.pages();
    const page = pages.find((candidate) => candidate.path === path);
    if (page === undefined) throw new Error(`${path} is not a public page`);
    return page;
  }

  /** The index for language models: what the site is and where the plain-text pages are. */
  public async llmsText(): Promise<string> {
    const [t, pages] = await Promise.all([getTranslations('seo'), this.pages()]);
    const [home] = pages;
    return new MarkdownDocument()
      .heading(1, siteConfig.name)
      .paragraph(`> ${home?.description ?? ''}`)
      .heading(2, t('pagesHeading'))
      .list(
        pages.map(
          (page) => `${MarkdownDocument.link(page.title, this.address(page.markdownPath))}: ${page.description}`,
        ),
      )
      .toString();
  }

  public async llmsFullText(): Promise<string> {
    const pages = await this.pages();
    const documents = await Promise.all(pages.map(async (page) => this.markdown(page.path)));
    return documents.join('\n');
  }

  /** The Markdown copy of one public page. */
  public async markdown(path: string): Promise<string> {
    const page = await this.page(path);
    const document = new MarkdownDocument().heading(1, page.title).paragraph(page.description);
    const [, section, id = ''] = path.split('/', 3);
    if (path === '/') await this.#welcome(document);
    else if (path === catalogueViewModel.address.courses) this.#courses(document);
    else await (section === 'courses' ? this.#course(document, id) : this.#syllabus(document, id));
    return document.toString();
  }

  #page(path: string, { title, description }: Pick<PublicPage, 'title' | 'description'>): PublicPage {
    return { path, title, description, markdownPath: `/markdown${path === '/' ? '/index' : path}.md` };
  }

  async #welcome(document: MarkdownDocument): Promise<void> {
    const t = await getTranslations('welcome');
    document.paragraph(t('lead')).heading(2, t('featuresHeading'));
    for (const card of CARDS) document.heading(3, t(`cards.${card}.heading`)).paragraph(t(`cards.${card}.body`));
    document.heading(2, t('aboutHeading')).paragraph(t('aboutBody')).heading(2, t('howHeading'));
    for (const step of STEPS) document.heading(3, t(`steps.${step}.heading`)).paragraph(t(`steps.${step}.body`));
    document.heading(2, t('dataHeading')).paragraph(t('dataBody'));
  }

  #courses(document: MarkdownDocument): void {
    document.list(
      catalogueViewModel.courses().map(({ name, href }) => MarkdownDocument.link(name, this.address(href))),
    );
  }

  async #course(document: MarkdownDocument, id: string): Promise<void> {
    const t = await getTranslations('catalogue');
    const course = catalogueViewModel.course(id);
    if (course === undefined) return;
    if (course.url !== undefined) document.paragraph(MarkdownDocument.link(t('openCourse'), course.url));
    if (course.lectures.length === 0) {
      document.paragraph(t('noLecturesBody'));
      return;
    }
    document.heading(2, t('lecturesHeading')).table(
      [t('number'), t('lecture'), t('section'), t('length')],
      course.lectures.map((lecture) => [
        String(lecture.number),
        lecture.youtubeUrl === undefined ? lecture.title : MarkdownDocument.link(lecture.title, lecture.youtubeUrl),
        lecture.section,
        lecture.length,
      ]),
    );
  }

  async #syllabus(document: MarkdownDocument, id: string): Promise<void> {
    const t = await getTranslations('catalogue');
    const syllabus = catalogueViewModel.syllabus(id);
    if (syllabus === undefined) return;
    for (const unit of syllabus.units) {
      document.heading(2, unit.heading).paragraph(unit.label ?? '');
      for (const topic of unit.topics) {
        document.paragraph(topic.group ?? '');
        document.heading(3, topic.title).list(topic.subtopics.map(({ title }) => title));
      }
    }
    if (syllabus.readings.length > 0) document.heading(2, t('readingHeading')).list(syllabus.readings);
  }
}

export const publicSiteViewModel = new PublicSiteViewModel();
