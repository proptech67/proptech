import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

/** Product name — the ONLY place it is defined. Rename here. */
export const APP_NAME = 'Homeloop'

export type Lang = 'uk' | 'en'
export const LANGS: Lang[] = ['uk', 'en']
const LOCALE: Record<Lang, string> = { uk: 'uk-UA', en: 'en-GB' }
const STORAGE_KEY = 'lang'

const uk = {
  'app.titleSuffix': 'прототип',
  'common.loading': 'Завантаження…',
  'common.signOut': 'Вийти',
  'common.back': 'Назад',
  'common.unknown': '?',

  'nav.objects': "Мої об'єкти",
  'nav.clients': 'Клієнти',
  'nav.network': 'Мережа',

  'unit.rooms': '{n}-к',
  'unit.area': '{n} м²',
  'unit.days': '{n} дн.',

  'login.subtitle': 'Прототип для агентств нерухомості Києва',
  'login.email': 'Email',
  'login.password': 'Пароль (від 6 символів)',
  'login.signIn': 'Увійти',
  'login.signUp': 'Створити акаунт',
  'login.toSignUp': 'Немає акаунта? Реєстрація',
  'login.toSignIn': 'Вже є акаунт? Увійти',
  'login.created': 'Акаунт створено. Якщо ввімкнено підтвердження email — перевірте пошту.',

  'join.title': 'Приєднатися до агентства',
  'join.codes': 'Демо-коди:',
  'join.or': 'або',
  'join.hint': 'Увійдіть під двома акаунтами в різні агентства — і перевірте, що вони не бачать одне одного.',
  'join.name': "Ваше ім'я",
  'join.code': 'Код агентства',
  'join.submit': 'Приєднатися',

  'objects.addTitle': "Додати об'єкт",
  'objects.street': 'Вулиця (вул. …)',
  'objects.house': 'Будинок',
  'objects.floor': 'Поверх',
  'objects.floorsTotal': 'Поверховість',
  'objects.area': 'Площа, м²',
  'objects.price': 'Ціна, $',
  'objects.owner': 'Власник',
  'objects.ownerPhone': 'Телефон власника',
  'objects.notes': 'Нотатки',
  'objects.exclusive': 'Ексклюзив',
  'objects.add': 'Додати',
  'objects.ownerPrivate': 'Контакт власника залишається тільки у вашому агентстві.',
  'objects.already': "Цей об'єкт уже є у вашій базі.",
  'objects.matched': 'Знайдено на порталах: {n} огол. ({a} активн.), впевненість {c}%.',
  'objects.history': 'Історія цін →',
  'objects.new': "На порталах не знайдено — новий об'єкт.",
  'objects.csvToggle': 'Імпорт з Excel/CSV',
  'objects.csvFormat': 'Формат рядка: район;вулиця;будинок;поверх;поверховість;кімнат;площа;ціна;ексклюзив(1/0)',
  'objects.csvImport': 'Імпортувати',
  'objects.csvRowError': 'Рядок «{line}»: {msg}',
  'objects.csvDone': 'Імпортовано: {n}',
  'objects.listTitle': "Мої об'єкти ({n})",
  'objects.thAddress': 'Адреса',
  'objects.thParams': 'Параметри',
  'objects.thMyPrice': 'Моя ціна',
  'objects.thPortals': 'Портали',
  'objects.thOnMarket': 'У продажу',
  'objects.thNetwork': 'Мережа',
  'objects.exclTag': 'ексклюз.',
  'objects.unpublish': 'Зняти',
  'objects.publish': 'У мережу',

  'detail.back': "← Мої об'єкти",
  'detail.floor': 'поверх {f}/{t}',
  'detail.onPortals': 'На порталах ({n})',
  'detail.notOnPortals': 'Не знайдено на жодному порталі.',
  'detail.thPortal': 'Портал',
  'detail.thPriceNow': 'Ціна зараз',
  'detail.thHistory': 'Історія ціни',
  'detail.thStatus': 'Статус',
  'detail.thFirstSeen': 'Вперше',
  'detail.active': 'активне',
  'detail.removed': 'знято {d}',
  'detail.contactTitle': 'Контакт з порталу',
  'detail.reveal': 'Показати номер (залишилось сьогодні: {n})',
  'detail.noContacts': 'Немає збережених контактів (або сплив строк зберігання).',
  'detail.revealLogged': 'Кожне відкриття номера записується в журнал і доступне керівнику агентства.',

  'clients.newTitle': 'Новий клієнт',
  'clients.name': "Ім'я",
  'clients.phone': 'Телефон',
  'clients.budget': 'Бюджет до, $',
  'clients.add': 'Додати клієнта',
  'clients.attached': 'Клієнт закріплюється за агентом на 90 днів.',
  'clients.listTitle': 'Клієнти ({n})',
  'clients.upTo': 'до {p}',
  'clients.match': 'Підібрати',
  'clients.matchTitle': 'Підбір',
  'clients.matchFor': 'Підбір: {name}',
  'clients.pickClient': 'Оберіть клієнта ліворуч.',
  'clients.noMatches': 'Нічого не підходить ні у вашій базі, ні в ексклюзивах мережі.',
  'clients.thObject': "Об'єкт",
  'clients.thPrice': 'Ціна',
  'clients.thSource': 'Джерело',
  'clients.own': 'моя база',
  'clients.network': 'мережа: {a}',
  'clients.createSelection': 'Створити добірку ({n})',
  'clients.link': 'Посилання для клієнта (14 днів):',
  'clients.copy': 'Копіювати',

  'network.title': 'Ексклюзиви мережі ({n})',
  'network.hint': 'Тільки те, що агентства самі опублікували. Без номера будинку й без контактів власника — контакт відкривається за згодою власника ексклюзиву.',
  'network.thAgency': 'Агентство',
  'network.thObject': "Об'єкт",
  'network.thPrice': 'Ціна',
  'network.mine': 'моє',
  'network.sent': 'Запит надіслано',
  'network.request': 'Запросити спільний продаж',

  'selection.title': 'Добірка для вас',
  'selection.agent': 'Агент:',
  'selection.validUntil': 'діє до {d}',
  'selection.floor': 'поверх {f}/{t}',
  'selection.watermark': 'Добірку підготовлено: {agent} ({agency}). Щоб домовитися про перегляд, зв’яжіться зі своїм агентом.',

  'login.heroTitle': "Усі об'єкти агентства — в одному місці",
  'login.heroText': 'Звірка з порталами, історія цін і обмін ексклюзивами з агентствами-партнерами.',
  'common.cancel': 'Скасувати',
  'common.save': 'Зберегти',
  'filter.allDistricts': 'Усі райони',
  'filter.rooms': 'Кімнат',
  'filter.anyRooms': 'Кімнат: усі',
  'filter.priceFrom': 'Ціна від, $',
  'filter.priceTo': 'до, $',
  'filter.search': 'Пошук за вулицею або районом',
  'filter.reset': 'Скинути',
  'filter.found': 'Знайдено: {n}',
  'badge.exclusive': 'Ексклюзив',
  'badge.network': 'У мережі',
  'badge.mine': 'Моє',
  'card.rooms': '{n} кімн.',
  'card.floor': 'поверх {f} з {t}',
  'card.floorOnly': 'поверх {f}',
  'objects.notOnPortals': 'Немає на порталах',
  'card.perM2': '{p}/м²',
  'card.noPhoto': 'Немає фото',
  'card.photos': '{n} фото',
  'objects.addToggle': "+ Додати об'єкт",
  'objects.photos': 'Фото: посилання https://, по одному в рядку',
  'objects.empty': "Поки що немає об'єктів. Додайте перший.",
  'objects.noResults': 'За цими фільтрами нічого не знайдено.',
  'objects.portalsShort': 'Портали: {a} з {n} активні',
  'objects.daysOnMarket': 'У продажу {n} дн.',
  'detail.titleFlat': '{rooms}-кімнатна квартира, {area} м²',
  'detail.yourPrice': 'Ваша ціна',
  'detail.owner': 'Власник (тільки ваше агентство)',
  'detail.notes': 'Нотатки',
  'detail.editPhotos': 'Змінити фото',
  'detail.prevPhoto': 'Попереднє фото',
  'detail.nextPhoto': 'Наступне фото',
  'facts.title': 'Характеристики',
  'facts.rooms': 'Кімнат',
  'facts.area': 'Загальна площа',
  'facts.floor': 'Поверх',
  'facts.district': 'Район',
  'facts.address': 'Адреса',
  'facts.added': 'Додано',
  'facts.pricePerM2': 'Ціна за м²',
  'clients.selected': 'Обрано: {n}',
  'selection.empty': "У добірці немає об'єктів.",
  'selection.preparedBy': 'Підготувала агенція {agency}',
  // DB error codes (raise exception in 002_functions.sql)
  'E_NOT_FOUND': "Об'єкт не знайдено",
  'E_NOT_SIGNED_IN': 'Ви не ввійшли в систему',
  'E_BAD_AGENCY_CODE': 'Неправильний код агентства',
  'E_NO_AGENCY': 'Ви не належите до жодного агентства',
  'E_NOT_VISIBLE': "Об'єкт не знайдено", // legacy code, same neutral text
  'E_REVEAL_LIMIT': 'Денний ліміт відкриття номерів вичерпано ({n})',
  'E_NO_PORTAL_CONTACTS': 'Контактів з порталів немає',
  'E_ONLY_OWN_EXCLUSIVE': 'Публікувати в мережу можна тільки власний ексклюзив',
  'E_NOT_PUBLISHED': "Об'єкт не опубліковано",
  'E_OWN_OBJECT': "Це ваш об'єкт",
  'E_CLIENT_NOT_FOUND': 'Клієнта не знайдено',
  'E_LINK_INVALID': 'Посилання недійсне або термін його дії сплив',
  // Supabase Auth error codes
  'auth.invalid_credentials': 'Неправильний email або пароль',
  'auth.user_already_exists': 'Користувач з таким email уже зареєстрований',
  'auth.weak_password': 'Пароль занадто слабкий (мінімум 6 символів)',
}

export type Key = keyof typeof uk

const en: Record<Key, string> = {
  'app.titleSuffix': 'prototype',
  'common.loading': 'Loading…',
  'common.signOut': 'Sign out',
  'common.back': 'Back',
  'common.unknown': '?',

  'nav.objects': 'My listings',
  'nav.clients': 'Clients',
  'nav.network': 'Network',

  'unit.rooms': '{n}-room',
  'unit.area': '{n} m²',
  'unit.days': '{n} d',

  'login.subtitle': 'Prototype for Kyiv real-estate agencies',
  'login.email': 'Email',
  'login.password': 'Password (at least 6 characters)',
  'login.signIn': 'Sign in',
  'login.signUp': 'Create account',
  'login.toSignUp': 'No account? Sign up',
  'login.toSignIn': 'Already have an account? Sign in',
  'login.created': 'Account created. If email confirmation is enabled, check your inbox.',

  'join.title': 'Join an agency',
  'join.codes': 'Demo codes:',
  'join.or': 'or',
  'join.hint': 'Sign in with two accounts in different agencies and check that they can’t see each other.',
  'join.name': 'Your name',
  'join.code': 'Agency code',
  'join.submit': 'Join',

  'objects.addTitle': 'Add a property',
  'objects.street': 'Street (вул. …)',
  'objects.house': 'Building',
  'objects.floor': 'Floor',
  'objects.floorsTotal': 'Total floors',
  'objects.area': 'Area, m²',
  'objects.price': 'Price, $',
  'objects.owner': 'Owner',
  'objects.ownerPhone': 'Owner’s phone',
  'objects.notes': 'Notes',
  'objects.exclusive': 'Exclusive',
  'objects.add': 'Add',
  'objects.ownerPrivate': 'The owner’s contact stays within your agency only.',
  'objects.already': 'This property is already in your database.',
  'objects.matched': 'Found on portals: {n} listings ({a} active), confidence {c}%.',
  'objects.history': 'Price history →',
  'objects.new': 'Not found on portals — new property.',
  'objects.csvToggle': 'Import from Excel/CSV',
  'objects.csvFormat': 'Row format: district;street;building;floor;total floors;rooms;area;price;exclusive(1/0)',
  'objects.csvImport': 'Import',
  'objects.csvRowError': 'Row “{line}”: {msg}',
  'objects.csvDone': 'Imported: {n}',
  'objects.listTitle': 'My listings ({n})',
  'objects.thAddress': 'Address',
  'objects.thParams': 'Details',
  'objects.thMyPrice': 'My price',
  'objects.thPortals': 'Portals',
  'objects.thOnMarket': 'On market',
  'objects.thNetwork': 'Network',
  'objects.exclTag': 'excl.',
  'objects.unpublish': 'Unpublish',
  'objects.publish': 'Publish',

  'detail.back': '← My listings',
  'detail.floor': 'floor {f}/{t}',
  'detail.onPortals': 'On portals ({n})',
  'detail.notOnPortals': 'Not found on any portal.',
  'detail.thPortal': 'Portal',
  'detail.thPriceNow': 'Current price',
  'detail.thHistory': 'Price history',
  'detail.thStatus': 'Status',
  'detail.thFirstSeen': 'First seen',
  'detail.active': 'active',
  'detail.removed': 'removed {d}',
  'detail.contactTitle': 'Portal contact',
  'detail.reveal': 'Show number ({n} left today)',
  'detail.noContacts': 'No stored contacts (or the retention period has expired).',
  'detail.revealLogged': 'Every number reveal is logged and shown to the agency manager.',

  'clients.newTitle': 'New client',
  'clients.name': 'Name',
  'clients.phone': 'Phone',
  'clients.budget': 'Budget up to, $',
  'clients.add': 'Add client',
  'clients.attached': 'The client is assigned to the agent for 90 days.',
  'clients.listTitle': 'Clients ({n})',
  'clients.upTo': 'up to {p}',
  'clients.match': 'Find matches',
  'clients.matchTitle': 'Matches',
  'clients.matchFor': 'Matches: {name}',
  'clients.pickClient': 'Pick a client on the left.',
  'clients.noMatches': 'Nothing matches in your database or in network exclusives.',
  'clients.thObject': 'Property',
  'clients.thPrice': 'Price',
  'clients.thSource': 'Source',
  'clients.own': 'my database',
  'clients.network': 'network: {a}',
  'clients.createSelection': 'Create selection ({n})',
  'clients.link': 'Link for the client (valid 14 days):',
  'clients.copy': 'Copy',

  'network.title': 'Network exclusives ({n})',
  'network.hint': 'Only what agencies have chosen to publish. No building number and no owner contacts — the contact is shared with the consent of the agency holding the exclusive.',
  'network.thAgency': 'Agency',
  'network.thObject': 'Property',
  'network.thPrice': 'Price',
  'network.mine': 'mine',
  'network.sent': 'Request sent',
  'network.request': 'Request co-brokerage',

  'selection.title': 'A selection for you',
  'selection.agent': 'Agent:',
  'selection.validUntil': 'valid until {d}',
  'selection.floor': 'floor {f}/{t}',
  'selection.watermark': 'Selection prepared by {agent} ({agency}). Contact your agent to arrange a viewing.',

  'login.heroTitle': 'All your agency’s listings in one place',
  'login.heroText': 'Portal matching, price history and exclusive sharing with partner agencies.',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'filter.allDistricts': 'All districts',
  'filter.rooms': 'Rooms',
  'filter.anyRooms': 'Rooms: any',
  'filter.priceFrom': 'Price from, $',
  'filter.priceTo': 'to, $',
  'filter.search': 'Search by street or district',
  'filter.reset': 'Reset',
  'filter.found': '{n} found',
  'badge.exclusive': 'Exclusive',
  'badge.network': 'In network',
  'badge.mine': 'Mine',
  'card.rooms': '{n} rooms',
  'card.floor': 'floor {f} of {t}',
  'card.floorOnly': 'floor {f}',
  'objects.notOnPortals': 'Not on portals',
  'card.perM2': '{p}/m²',
  'card.noPhoto': 'No photo',
  'card.photos': '{n} photos',
  'objects.addToggle': '+ Add property',
  'objects.photos': 'Photos: https:// links, one per line',
  'objects.empty': 'No properties yet. Add your first one.',
  'objects.noResults': 'No properties match these filters.',
  'objects.portalsShort': 'Portals: {a} of {n} active',
  'objects.daysOnMarket': 'On market {n} d',
  'detail.titleFlat': '{rooms}-room flat, {area} m²',
  'detail.yourPrice': 'Your price',
  'detail.owner': 'Owner (your agency only)',
  'detail.notes': 'Notes',
  'detail.editPhotos': 'Edit photos',
  'detail.prevPhoto': 'Previous photo',
  'detail.nextPhoto': 'Next photo',
  'facts.title': 'Key facts',
  'facts.rooms': 'Rooms',
  'facts.area': 'Total area',
  'facts.floor': 'Floor',
  'facts.district': 'District',
  'facts.address': 'Address',
  'facts.added': 'Added',
  'facts.pricePerM2': 'Price per m²',
  'clients.selected': 'Selected: {n}',
  'selection.empty': 'This selection is empty.',
  'selection.preparedBy': 'Prepared by {agency}',
  'E_NOT_FOUND': 'Object not found',
  'E_NOT_SIGNED_IN': 'You are not signed in',
  'E_BAD_AGENCY_CODE': 'Invalid agency code',
  'E_NO_AGENCY': 'You are not a member of any agency',
  'E_NOT_VISIBLE': 'Object not found',
  'E_REVEAL_LIMIT': 'Daily phone reveal limit reached ({n})',
  'E_NO_PORTAL_CONTACTS': 'No portal contacts available',
  'E_ONLY_OWN_EXCLUSIVE': 'You can only publish your own exclusive to the network',
  'E_NOT_PUBLISHED': 'This property is not published',
  'E_OWN_OBJECT': 'This is your own property',
  'E_CLIENT_NOT_FOUND': 'Client not found',
  'E_LINK_INVALID': 'This link is invalid or has expired',
  'auth.invalid_credentials': 'Wrong email or password',
  'auth.user_already_exists': 'A user with this email is already registered',
  'auth.weak_password': 'Password is too weak (at least 6 characters)',
}

const DICT: Record<Lang, Record<Key, string>> = { uk, en }

/** District names are stored in Ukrainian in the DB; English labels are display-only. */
const DISTRICT_EN: Record<string, string> = {
  'Печерський': 'Pecherskyi', 'Шевченківський': 'Shevchenkivskyi', 'Голосіївський': 'Holosiivskyi',
  'Оболонський': 'Obolonskyi', 'Дарницький': 'Darnytskyi', 'Дніпровський': 'Dniprovskyi',
  "Солом'янський": 'Solomianskyi', 'Подільський': 'Podilskyi',
}
const SOURCES: Record<Lang, Record<string, string>> = {
  uk: { olx: 'OLX', domria: 'DOM.RIA', lun: 'ЛУН', rieltor: 'Rieltor.ua' },
  en: { olx: 'OLX', domria: 'DOM.RIA', lun: 'LUN', rieltor: 'Rieltor.ua' },
}

function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'uk' || saved === 'en') return saved
  } catch { /* localStorage unavailable */ }
  return (navigator.language || '').toLowerCase().startsWith('en') ? 'en' : 'uk'
}

// Module-level current language, so non-React code (rpc helper) can translate too.
let current: Lang = detectLang()
export const getLang = () => current

export type Vars = Record<string, string | number>
export function translate(lang: Lang, key: Key, vars?: Vars): string {
  const s = DICT[lang][key] ?? DICT.uk[key] ?? key
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s
}
/** t() for the current language, usable outside React */
export const t = (key: Key, vars?: Vars) => translate(current, key, vars)
export const hasKey = (key: string): key is Key => key in uk

/** Map a DB error code ("E_CODE" or "E_CODE:arg") to a localized message; unknown → raw message. */
export function errorMessage(raw: string, lang: Lang = current): string {
  const m = /^(E_[A-Z_]+)(?::(.*))?$/.exec(raw.trim())
  if (m && hasKey(m[1])) return translate(lang, m[1], { n: m[2] ?? '' })
  return raw
}

function makeApi(lang: Lang, setLang: (l: Lang) => void) {
  const locale = LOCALE[lang]
  const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const num = (n: number | null | undefined) => (n == null ? '—' : nf.format(Number(n)))
  return {
    lang, setLang, locale,
    t: (key: Key, vars?: Vars) => translate(lang, key, vars),
    num,
    usd: (n: number | null | undefined) => (n == null ? '—' : '$' + nf.format(Math.round(Number(n)))),
    date: (s: string) => new Date(s).toLocaleDateString(locale),
    district: (d: string) => (lang === 'en' ? DISTRICT_EN[d] ?? d : d),
    source: (s: string) => SOURCES[lang][s] ?? s,
    rooms: (n: number | string) => translate(lang, 'unit.rooms', { n }),
    roomsLong: (n: number) => (lang === 'en' && n === 1 ? '1 room' : translate(lang, 'card.rooms', { n })),
    area: (n: number | null | undefined) => translate(lang, 'unit.area', { n: num(n) }),
  }
}
export type I18n = ReturnType<typeof makeApi>

const Ctx = createContext<I18n>(makeApi(current, () => {}))

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current)
  const setLang = useCallback((l: Lang) => {
    current = l
    try { localStorage.setItem(STORAGE_KEY, l) } catch { /* ignore */ }
    setLangState(l)
  }, [])
  useEffect(() => {
    current = lang
    document.documentElement.lang = lang
    document.title = `${APP_NAME} — ${translate(lang, 'app.titleSuffix')}`
  }, [lang])
  const api = useMemo(() => makeApi(lang, setLang), [lang, setLang])
  return createElement(Ctx.Provider, { value: api }, children)
}

export const useI18n = () => useContext(Ctx)

/** UK | EN switcher */
export function LangSwitch({ className }: { className?: string }) {
  const { lang, setLang } = useI18n()
  return createElement('span', { className: 'langswitch ' + (className ?? '') },
    ...LANGS.flatMap((l, i) => [
      i > 0 ? createElement('span', { key: 'sep' + i, className: 'sep' }, '|') : null,
      createElement('button', {
        key: l, type: 'button', className: 'link' + (l === lang ? ' on' : ''),
        'aria-pressed': l === lang, onClick: () => setLang(l),
      }, l.toUpperCase()),
    ]))
}
