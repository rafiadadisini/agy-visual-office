/**
 * Mendefinisikan kode bahasa antarmuka yang didukung aplikasi AGY Visual Office.
 */
export type Locale = "en" | "id";

/**
 * Mendefinisikan namespace kamus untuk elemen umum, tema, bahasa, aksi, dan batas error.
 */
export interface CommonDictionary {
  appName: string;
  appDescription: string;
  theme: {
    activateLight: string;
    activateDark: string;
    switchToLight: string;
    switchToDark: string;
    lightLabel: string;
    darkLabel: string;
  };
  locale: {
    switchToIdAria: string;
    switchToEnAria: string;
    switchToIdTitle: string;
    switchToEnTitle: string;
    englishCode: string;
    indonesianCode: string;
  };
  actions: {
    close: string;
    retry: string;
    fullReload: string;
    tryRecover: string;
    resetFilter: string;
    copy: string;
    copied: string;
    backToHome3d: string;
    backShort3d: string;
    skipToMain: string;
  };
  states: {
    loading: string;
    notAvailable: string;
    unavailable: string;
    unknown: string;
    active: string;
    idle: string;
    manual: string;
  };
  units: {
    secondsShort: string;
    millisecondsShort: string;
  };
  errorBoundary: {
    routeTitle: string;
    routeDescription: string;
    referenceCode: string;
    globalTitle: string;
    globalDescription: string;
  };
}

/**
 * Mendefinisikan namespace kamus untuk navigasi Sidebar, link rute, dan daftar area kantor 3D.
 */
export interface NavDictionary {
  mainNavAriaLabel: string;
  sidebarAriaLabel: string;
  openMenuAriaLabel: string;
  closeMenuAriaLabel: string;
  closeBackdropAriaLabel: string;
  home: string;
  monitoring: string;
  tokenUsage: string;
  progress: string;
  logs: string;
  history: string;
  docs: string;
  logout: string;
  loggingOut: string;
  areas: {
    working: string;
    server: string;
    lounge: string;
    coridor: string;
    outdoor: string;
  };
}

/**
 * Mendefinisikan namespace kamus untuk halaman autentikasi dan validasi form login.
 */
export interface AuthDictionary {
  pageAriaLabel: string;
  subtitle: string;
  checkingSession: string;
  loadingForm: string;
  usernameLabel: string;
  usernamePlaceholder: string;
  usernameRequired: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  passwordRequired: string;
  showPassword: string;
  hidePassword: string;
  submitIdle: string;
  submitLoading: string;
  errorAuthNotConfigured: string;
  errorRateLimit: string;
  errorMissingCredentials: string;
  errorInvalidCredentials: string;
  errorSessionTokenFailed: string;
  errorGeneric: string;
  errorNetwork: string;
}

/**
 * Mendefinisikan namespace kamus untuk shell halaman utama 3D, kanvas WebGL, dan notice status runtime.
 */
export interface HomepageDictionary {
  mainAriaLabel: string;
  srHeading: string;
  canvasAriaLabel: string;
  showFloatingMenus: string;
  hideFloatingMenus: string;
  canvasWorkingFallback: string;
  canvasDisconnectedFallback: string;
  agentsMissingWarning: {
    title: string;
    description: string;
    dismissAriaLabel: string;
  };
  status: {
    connectingTitle: string;
    connectingDescription: string;
    disconnectedTitle: string;
    disconnectedDescriptionFallback: string;
    backendErrorTitle: string;
    emptyTitle: string;
    emptyDescriptionFallback: string;
    sseInterruptedTitle: string;
    webglUnavailableTitle: string;
    webglUnavailableFallback: string;
    webglLostTitle: string;
    webglLostDescription: string;
  };
}

/**
 * Mendefinisikan namespace kamus untuk seluruh widget dan menu kontrol floating pada Homepage 3D.
 */
export interface FloatingDictionary {
  telemetry: {
    ariaLabel: string;
    title: string;
    expandAriaLabel: string;
    collapseAriaLabel: string;
    metrics: {
      agent: string;
      tokenUsage: string;
      progress: string;
      serverArea: string;
    };
    notes: {
      loading: string;
      unavailable: string;
      notAvailableYet: string;
      idleTemplate: string;
      totalTokens: string;
      workspaceFolders: string;
    };
    tokenTitleTemplate: string;
    pendingFeedbackTitle: string;
    updatedAtUnavailable: string;
    connectingSummary: string;
    unavailableSummary: string;
    logsLabel: string;
    historyLabel: string;
    activeJobsTitle: string;
    activeJobsAriaLabel: string;
    subagentBadge: string;
    errorBadge: string;
    killedBadge: string;
    activityKinds: {
      coding: string;
      reading: string;
      terminal: string;
      orchestrating: string;
      researching: string;
      thinking: string;
      idle: string;
      processing: string;
    };
  };
  camera: {
    followButton: string;
    followPanelAriaLabel: string;
    followPanelTitle: string;
    closeFollowPanelAriaLabel: string;
    followDisconnected: string;
    followWaiting: string;
    followEmpty: string;
    unfollowAgent: string;
    inspectAgentAriaTemplate: string;
    inspectAgentTitleTemplate: string;
    tourButton: string;
    tourPanelAriaLabel: string;
    tourPanelTitle: string;
    closeTourPanelAriaLabel: string;
    tourAutoTitle: string;
    tourAutoDescription: string;
    tourActiveOnlyTitle: string;
    tourActiveOnlyDescription: string;
    tourNoActiveAgents: string;
    tourCurrentTargetTemplate: string;
    tourAvailableSummaryTemplate: string;
    stopTourButton: string;
    tourBadgeAutoTemplate: string;
    tourBadgeAutoWaiting: string;
    tourBadgeActiveTemplate: string;
    tourBadgeActiveWaiting: string;
    followBadgeTemplate: string;
    stopCameraModeAriaLabel: string;
    stopCameraModeTitle: string;
    rackButton: string;
    rackPanelAriaLabel: string;
    rackPanelTitle: string;
    closeRackPanelAriaLabel: string;
    rackDisconnected: string;
    rackWaiting: string;
    rackEmpty: string;
  };
  blueprint: {
    toggleButton: string;
    hudTitle: string;
    hudAriaLabel: string;
    closeHudAriaLabel: string;
    openHudButton: string;
    hudCodeTemplate: string;
    pinnedBadge: string;
    hoverBadge: string;
    pinnedAnnouncementTemplate: string;
    emptyHint: string;
    cellCodeLabel: string;
    axisX: string;
    axisY: string;
    axisZ: string;
    areaLabel: string;
    objectLabel: string;
    unpinButton: string;
  };
  viewport: {
    controlsAriaLabel: string;
    areaMenuAriaLabel: string;
    areaMenuTitle: string;
    closeAreaMenuAriaLabel: string;
    resetViewAriaLabel: string;
    resetViewTitle: string;
    zoomInAriaLabel: string;
    zoomInTitle: string;
    zoomOutAriaLabel: string;
    zoomOutTitle: string;
    focusAreaAriaLabel: string;
    focusAreaTitle: string;
    fullscreenEnter: string;
    fullscreenExit: string;
  };
}

/**
 * Mendefinisikan namespace kamus untuk drawer inspeksi agent dan rak server pada scene 3D.
 */
export interface InspectorDictionary {
  agent: {
    closeBackdropAriaLabel: string;
    closePanelAriaLabel: string;
    tiers: {
      utama: string;
      orkestrator: string;
      pengawas: string;
      spesialis: string;
      otomatis: string;
    };
    health: {
      normal: string;
      error: string;
      killed: string;
    };
    currentActivityLabel: string;
    noCurrentActivity: string;
    avgLatencyLabel: string;
    messageQueueLabel: string;
    undeliveredTemplate: string;
    zeroPending: string;
    lastActiveLabel: string;
    notRecorded: string;
    targetFileLabel: string;
    targetFolderLabel: string;
    lastCommandLabel: string;
    interactionSectionAriaLabel: string;
    interactionTitle: string;
    delegationTo: string;
    messageTo: string;
    timeLabelTemplate: string;
    queuedMessageFallback: string;
    errorSectionAriaLabel: string;
    errorTitle: string;
    thinkingSectionAriaLabel: string;
    thinkingTitle: string;
    followAgent: string;
    unfollowAgent: string;
  };
  rack: {
    closeBackdropAriaLabel: string;
    closePanelAriaLabel: string;
    kinds: {
      code: string;
      docs: string;
      trash: string;
      workspace: string;
    };
    manualActivityBadge: string;
    itemCountLabel: string;
    lastUpdatedLabel: string;
    gitSectionAriaLabel: string;
    gitStatusTitle: string;
    gitNotRepo: string;
    gitDirtyTemplate: string;
    gitClean: string;
    gitBranchLabel: string;
    lastCommitLabel: string;
    lastActivitySectionAriaLabel: string;
    lastActivityTitle: string;
    activitySources: {
      manual: string;
      agent: string;
      none: string;
    };
  };
}

/**
 * Mendefinisikan namespace kamus untuk seluruh halaman, komponen, grafik, dan tabel pemantauan runtime.
 */
export interface MonitoringDictionary {
  metaBar: {
    ariaLabel: string;
    updatedTemplate: string;
    loadingTime: string;
    notAvailableTime: string;
    loadingNote: string;
    unavailableNote: string;
  };
  statusBadge: {
    waiting: string;
    empty: string;
    error: string;
  };
  connectionBadge: {
    loading: string;
    loadingShort: string;
    disconnected: string;
    disconnectedShort: string;
    connected: string;
    connectedShort: string;
    partial: string;
    partialShort: string;
    empty: string;
    emptyShort: string;
  };
  pagination: {
    navAriaTemplate: string;
    summaryTemplate: string;
    prevAriaTemplate: string;
    prevLabel: string;
    nextAriaTemplate: string;
    nextLabel: string;
  };
  pages: {
    tokenUsage: {
      title: string;
      subtitle: string;
    };
    progress: {
      title: string;
      subtitle: string;
    };
    logs: {
      title: string;
      subtitle: string;
    };
  };
  tokenUsage: {
    waitingTitle: string;
    waitingDescription: string;
    errorTitle: string;
    errorFallbackDescription: string;
    emptyTitle: string;
    emptyDescriptionFallback: string;
    filterAriaLabel: string;
    scopeLabel: string;
    scopes: {
      active: string;
      today: string;
      all: string;
    };
    sessionIdTemplate: string;
    noActiveSession: string;
    activeConversationsTemplate: string;
    autoFallbackNoticeTemplate: string;
    emptyScopeActiveTitle: string;
    emptyScopeActiveDescription: string;
    emptyScopeTodayTitle: string;
    emptyScopeTodayDescription: string;
    viewTodayButton: string;
    viewAllSessionsButton: string;
    summaryAriaLabel: string;
    cards: {
      totalTokens: string;
      totalNoteTemplate: string;
      input: string;
      inputNote: string;
      cacheRead: string;
      cacheReadNote: string;
      output: string;
      outputNote: string;
      cacheHitRatio: string;
      cacheHitRatioNote: string;
      detectedModels: string;
      noModelsRecorded: string;
    };
    chart: {
      sectionAriaLabel: string;
      title: string;
      samplesCountTemplate: string;
      initErrorFallback: string;
      initErrorTitle: string;
      canvasAriaLabel: string;
      tooltipAgentPrefix: string;
      tooltipModelPrefix: string;
      seriesTotal: string;
      seriesInput: string;
      seriesOutput: string;
      seriesCacheRead: string;
    };
    modelBreakdown: {
      sectionAriaLabel: string;
      title: string;
      countTemplate: string;
      tableAriaLabel: string;
      colModel: string;
      colCalls: string;
      colInput: string;
      colCacheRead: string;
      colOutput: string;
      colTotalTokens: string;
      colCacheHitRatio: string;
    };
    recentSamples: {
      sectionAriaLabel: string;
      title: string;
      countTemplate: string;
      tableAriaLabel: string;
      colTime: string;
      colAgent: string;
      colModel: string;
      colInput: string;
      colCacheRead: string;
      colOutput: string;
      colTotalTokens: string;
      colCacheHitRatio: string;
      timeUnavailable: string;
    };
  };
  progress: {
    waitingTitle: string;
    waitingDescription: string;
    errorTitle: string;
    errorFallbackDescription: string;
    emptyTitle: string;
    emptyDescriptionFallback: string;
    activeTaskAriaLabel: string;
    activeTaskLabel: string;
    summaryAriaLabel: string;
    cards: {
      avgProgress: string;
      avgNoteAllSessions: string;
      avgNoteUnavailable: string;
      totalSessions: string;
      totalSessionsNoteTemplate: string;
      totalSessionsEmptyNote: string;
      stepRatio: string;
      stepRatioNote: string;
      stepRatioEmptyNote: string;
    };
    checklist: {
      sectionAriaLabel: string;
      kicker: string;
      completedTemplate: string;
      emptyItems: string;
    };
    delegation: {
      sectionAriaLabel: string;
      title: string;
      nodesCountTemplate: string;
      depthTemplate: string;
      stepsTemplate: string;
      latencyTemplate: string;
    };
    sessions: {
      sectionAriaLabel: string;
      metaTemplate: string;
      timeUnavailable: string;
      stepsCompletedTemplate: string;
      stepsUnavailable: string;
      progressBarAriaTemplate: string;
    };
  };
  logs: {
    tablistAriaLabel: string;
    tabs: {
      runtime: string;
      workspace: string;
    };
    runtime: {
      waitingTitle: string;
      waitingDescription: string;
      errorTitle: string;
      errorFallbackDescription: string;
      emptyTitle: string;
      emptyDescriptionFallback: string;
      filterAriaLabel: string;
      levelLabel: string;
      allCountTemplate: string;
      agentLabel: string;
      allAgents: string;
      searchPlaceholder: string;
      searchAriaLabel: string;
      emptyFilterMessage: string;
      listAriaLabel: string;
      showingTemplate: string;
      timeUnavailable: string;
      itemLabel: string;
    };
    workspace: {
      waitingTitle: string;
      waitingDescription: string;
      errorTitle: string;
      errorFallbackDescription: string;
      emptyTitle: string;
      emptyDescriptionFallback: string;
      filterAriaLabel: string;
      sourceLabel: string;
      categoryLabel: string;
      searchPlaceholder: string;
      searchAriaLabel: string;
      sources: {
        all: string;
        agent: string;
        manual: string;
        system: string;
      };
      categories: {
        all: string;
        git: string;
        docs: string;
        trash: string;
        folder: string;
      };
      emptyFilterMessage: string;
      listAriaLabel: string;
      showingTemplate: string;
      attributionTemplate: string;
      timeUnavailable: string;
      itemLabel: string;
    };
  };
}

/**
 * Mendefinisikan namespace kamus untuk halaman dan tampilan riwayat aktivitas workspace.
 */
export interface HistoryDictionary {
  page: {
    title: string;
    subtitle: string;
  };
  waitingTitle: string;
  waitingDescription: string;
  errorTitle: string;
  errorFallbackDescription: string;
  emptyTitle: string;
  emptyDescriptionFallback: string;
  filterAriaLabel: string;
  statusLabel: string;
  allCountTemplate: string;
  searchPlaceholder: string;
  searchAriaLabel: string;
  emptyFilterMessage: string;
  listAriaLabel: string;
  showingTemplate: string;
  sourceTemplate: string;
  idTemplate: string;
  timeUnavailable: string;
  itemLabel: string;
}

/**
 * Mendefinisikan namespace kamus untuk pesan status transport stream SSE dan fallback HTTP runtime.
 */
export interface RuntimeDictionary {
  sseDisconnectMessage: string;
  unauthorizedError: string;
  snapshotHttpErrorTemplate: string;
  sseInvalidPayload: string;
  sseServerErrorFallback: string;
  requestTimeout: string;
  networkFetchError: string;
}

/**
 * Mendefinisikan kategori topik pada halaman dokumentasi operasional.
 */
export type DocSectionCategory =
  | "overview"
  | "architecture"
  | "workflow"
  | "operations"
  | "reference";

/**
 * Mendefinisikan blok contoh kode atau perintah terminal yang dapat disalin pada halaman dokumentasi.
 */
export interface DocCodeBlock {
  id: string;
  title?: string;
  language: string;
  code: string;
}

/**
 * Mendefinisikan tabel referensi terstruktur pada sub-bagian dokumentasi.
 */
export interface DocTable {
  caption: string;
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}

/**
 * Mendefinisikan item daftar berlabel dan deskripsi faktual pada sub-bagian dokumentasi.
 */
export interface DocItem {
  label: string;
  detail: string;
  badge?: string;
}

/**
 * Mendefinisikan sub-bagian di dalam satu topik dokumentasi operasional.
 */
export interface DocSubsection {
  id: string;
  title: string;
  paragraphs?: readonly string[];
  items?: readonly DocItem[];
  table?: DocTable;
  codeBlocks?: readonly DocCodeBlock[];
  note?: string;
}

/**
 * Mendefinisikan satu topik lengkap pada halaman dokumentasi operasional.
 */
export interface DocTopicSection {
  id: string;
  navLabel: string;
  category: DocSectionCategory;
  title: string;
  summary: string;
  sourceFiles: readonly string[];
  subsections: readonly DocSubsection[];
}

/**
 * Mendefinisikan namespace kamus untuk halaman dokumentasi operasional pada Fase 6.
 */
export interface DocsDictionary {
  page: {
    title: string;
    subtitle: string;
  };
  navTitle: string;
  searchPlaceholder: string;
  searchAriaLabel: string;
  clearSearch: string;
  resetSearchButton: string;
  emptySearch: string;
  tocTitle: string;
  mobileTocLabel: string;
  lastUpdatedLabel: string;
  sourceLabel: string;
  sourceFilesLabel: string;
  loadingError: string;
  notFoundTitle: string;
  notFoundDescription: string;
  allCategoriesLabel: string;
  filterAriaLabel: string;
  topicsCountTemplate: string;
  copyCodeAriaTemplate: string;
  copyFailed: string;
  sections: Record<DocSectionCategory, string>;
  topics: readonly DocTopicSection[];
}

/**
 * Mendefinisikan namespace kamus untuk seluruh label visualisasi kantor 3D, badge avatar, rak server, dan inspeksi Blueprint.
 */
export interface Scene3dDictionary {
  errors: {
    webglUnavailable: string;
    webglInitFailedTemplate: string;
  };
  wallboard: {
    title: string;
    connecting: string;
    waitingTime: string;
    currentWorkHeading: string;
    manualEditTemplate: string;
    noActiveWork: string;
    multipleActiveWorksTemplate: string;
    activeWorkFallback: string;
    workingAgentsLabel: string;
    activeStepTemplate: string;
    runningActivitiesTemplate: string;
    allAgentsIdle: string;
    connectionBadges: {
      connected: string;
      partial: string;
      empty: string;
      disconnected: string;
    };
    workflowStages: {
      idle: string;
      active: string;
      delegating: string;
      waiting_input: string;
      error: string;
    };
  };
  avatar: {
    idleActivities: {
      drinking_coffee: string;
      sitting_sofa: string;
      reading_book: string;
      playing_game: string;
      eating: string;
      using_pantry: string;
      walking_lounge: string;
    };
    pantrySlots: {
      sink: string;
      microwave: string;
      dispenser: string;
    };
    subtitles: {
      killed: string;
      error: string;
      visiting: string;
      visitingRackTemplate: string;
      working: string;
    };
    feedbackBadge: string;
  };
  rack: {
    gitDirtyTemplate: string;
    gitCleanTemplate: string;
    itemCountTemplate: string;
  };
  areas: {
    server: string;
    working: string;
    coridor: string;
    lounge: string;
    outdoor: string;
  };
  objects: {
    floorBase: string;
    avatarTemplate: string;
    undeliveredMessageIndicator: string;
    feedbackBadge: string;
    serverRackTemplate: string;
    workstationTemplate: string;
    workstationMonitor: string;
    deskKeyboard: string;
    deskMouseSet: string;
    deskNameplate: string;
    specialtyDeskPropsTemplate: string;
    indoorPlant: string;
    outdoorTree: string;
    decorativeBush: string;
    gardenLamp: string;
    loungeWallTv: string;
    workingWallLedMonitor: string;
    loungePantry: string;
    loungeSofa: string;
    loungeCoffeeTable: string;
    coffeeMug: string;
    loungeBookshelf: string;
    loungeReadingChair: string;
    gameTvCabinet: string;
    gameConsole: string;
    loungeGameTv: string;
    gameBeanbag: string;
    loungeDiningTable: string;
    loungeDiningChair: string;
    diningPlate: string;
    tiers: {
      utama: string;
      orkestrator: string;
      pengawas: string;
      spesialis: string;
      otomatis: string;
    };
  };
}

/**
 * Mendefinisikan kontrak lengkap kamus i18n modular untuk seluruh aplikasi AGY Visual Office.
 */
export interface I18nDictionary {
  common: CommonDictionary;
  nav: NavDictionary;
  auth: AuthDictionary;
  homepage: HomepageDictionary;
  floating: FloatingDictionary;
  inspector: InspectorDictionary;
  monitoring: MonitoringDictionary;
  history: HistoryDictionary;
  runtime: RuntimeDictionary;
  docs: DocsDictionary;
  scene3d: Scene3dDictionary;
}
