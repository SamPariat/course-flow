import { QueryClient } from '@tanstack/react-query';
import type { AxiosInstance } from 'axios';

import { LibraryRepository } from '@/features/classroom/model/library-repository';
import { CourseRepository } from '@/features/courses/model/course-repository';
import type { MaterialDraft } from '@/features/courses/model/material-draft';
import { MaterialRepository } from '@/features/courses/model/material-repository';
import { FeatureFlagRepository } from '@/features/feature-flags/model/feature-flag-repository';
import { NewLinks } from '@/features/people/model/new-links';
import { PeopleRepository } from '@/features/people/model/people-repository';
import { BrowserPage } from '@/features/session/model/browser-page';
import { DeviceLinkRepository } from '@/features/session/model/device-link-repository';
import { InviteRepository } from '@/features/session/model/invite-repository';
import { OwnerRepository } from '@/features/session/model/owner-repository';
import { SessionRepository } from '@/features/session/model/session-repository';
import { ViewerRepository } from '@/features/session/model/viewer-repository';
import type { ImportDraft } from '@/features/syllabus/model/import-draft';
import { SyllabusDesk } from '@/features/syllabus/model/syllabus-desk';
import { SyllabusRepository } from '@/features/syllabus/model/syllabus-repository';
import { ApiCaller } from '@/shared/api/api-caller';
import { ApiError } from '@/shared/api/api-error';
import { Drafts } from '@/shared/api/drafts';
import { GraphQLClient } from '@/shared/api/graphql-client';
import { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import { RestClient } from '@/shared/api/rest-client';
import { SessionCache } from '@/shared/api/session-cache';
import { SessionGate } from '@/shared/api/session-gate';
import { TabNews } from '@/shared/api/tab-news';
import { siteConfig } from '@/shared/config/site-config';
import { BeaconTransport } from '@/shared/logging/beacon-transport';
import type { LogTransport } from '@/shared/logging/log-entry';
import { Logger } from '@/shared/logging/logger';

const MOST_RETRIES = 3;

export interface AppOverrides {
  /** For tests: the network. */
  readonly http?: AxiosInstance;
  /** For tests: where log entries go. */
  readonly logs?: LogTransport;
  readonly page?: BrowserPage;
  /** For tests: the other tabs. */
  readonly tabs?: TabNews;
}

/** Builds every object the app shares and hands them to the view models. */
export class AppContainer {
  public readonly logger: Logger;
  public readonly queries: QueryClient;
  public readonly gate: SessionGate;
  public readonly page: BrowserPage;
  public readonly sessions: SessionRepository;
  public readonly invites: InviteRepository;
  public readonly deviceLinks: DeviceLinkRepository;
  public readonly owner: OwnerRepository;
  public readonly viewer: ViewerRepository;
  public readonly people: PeopleRepository;
  public readonly flags: FeatureFlagRepository;
  public readonly courses: CourseRepository;
  public readonly material: MaterialRepository;
  public readonly syllabi: SyllabusRepository;
  public readonly library: LibraryRepository;
  public readonly newLinks = new NewLinks();
  public readonly syllabusDesk = new SyllabusDesk();
  public readonly materialDrafts = new Drafts<MaterialDraft>();
  public readonly importDrafts = new Drafts<ImportDraft>();
  readonly #tabs: TabNews;
  #wasTold = false;

  public constructor({
    http,
    logs = new BeaconTransport(),
    page = new BrowserPage(),
    tabs = new TabNews(),
  }: AppOverrides = {}) {
    this.logger = new Logger(logs, siteConfig.release, () => location.pathname);
    this.queries = new QueryClient({
      defaultOptions: {
        queries: {
          retry: (failures, error) => failures < MOST_RETRIES && error instanceof ApiError && error.isWorthRetrying,
        },
        // A change must not wait for the network and be made long after the click, when the person thinks it failed or was
        // cancelled. It is tried at once, and once: asking again is up to them.
        mutations: { networkMode: 'always', retry: false },
      },
    });
    this.gate = new SessionGate();
    new SessionCache(this.queries).follow(this.gate);
    // With the session cache, so that nobody else is ever shown them.
    this.gate.subscribe((change) => {
      if (change === 'found') return;
      this.newLinks.clear();
      this.syllabusDesk.clear();
      this.materialDrafts.clear();
      this.importDrafts.clear();
    });
    this.#tabs = tabs;
    // Signing in and out is told in full. A page load that finds somebody may follow a sign-in that was never told,
    // so the others are asked to look at who is there, and no more. A tab that was told does not tell in turn, and a
    // switch is only ever found out.
    this.gate.subscribe((change) => {
      if (change === 'signed-in' || change === 'signed-out') tabs.tell();
      if (change === 'found' && this.gate.generation === 0 && !this.#wasTold) tabs.tell('here');
    });
    this.page = page;
    const rest = new RestClient(this.logger, http, { gate: this.gate });
    const graphql = new GraphQLQueryAdapter(
      new GraphQLClient(new ApiCaller(this.logger, this.gate, http)),
      this.queries,
      this.gate,
    );
    this.sessions = new SessionRepository(rest);
    this.invites = new InviteRepository(rest);
    this.deviceLinks = new DeviceLinkRepository(rest);
    this.owner = new OwnerRepository(rest);
    this.viewer = new ViewerRepository(graphql);
    this.people = new PeopleRepository(graphql);
    this.flags = new FeatureFlagRepository(graphql);
    this.courses = new CourseRepository(graphql);
    this.material = new MaterialRepository(graphql);
    this.syllabi = new SyllabusRepository(graphql);
    this.library = new LibraryRepository(graphql);
  }

  /**
   * Asks again who is there when another tab says something changed, or when the browser shows this page as it was left.
   * Answers with how to stop.
   */
  public follow(): () => void {
    const ask = () => {
      // The session and everything from GraphQL, `viewer` with it: whose it is shows there.
      void this.queries.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] === 'graphql' || queryKey[1] === SessionCache.key[1],
      });
    };
    const stopListening = this.#tabs.listen((news) => {
      this.#wasTold = true;
      if (news === 'changed') ask();
      else void this.queries.invalidateQueries({ queryKey: this.viewer.read().queryKey });
    });
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) ask();
    };
    addEventListener('pageshow', shown);
    return () => {
      stopListening();
      removeEventListener('pageshow', shown);
    };
  }
}
