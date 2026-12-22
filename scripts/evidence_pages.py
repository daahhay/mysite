"""Render bilingual evidence pages and the shared browser search indexes."""

from collections import defaultdict
from datetime import date, datetime, time, timezone
from email.utils import format_datetime
from html import escape
import json
from urllib.parse import urlsplit
from xml.etree import ElementTree


RUSSIAN = {
    'Clinical Evidence': 'Клиническая доказательная база',
    'Landmark clinical trials, clinical guidelines and recent advances in medicine.':
        'Ключевые клинические исследования, рекомендации и новые научные публикации.',
    'Evidence sections': 'Разделы доказательной базы',
    'Publication': 'Публикация',
    'Study overview': 'Описание исследования',
    'Key findings': 'Основные результаты',
    'Clinical relevance': 'Клиническое значение',
    'Document': 'Документ',
    'Organization and year': 'Организация и год',
    'Key recommendations': 'Основные рекомендации',
    'Clinical implications': 'Значение для практики',
    'Original publication': 'Оригинальная публикация',
    'Full text': 'Полный текст',
    'Related publications': 'Связанные публикации',
    'Related blog articles': 'Связанные статьи блога',
    'Recently added': 'Недавно добавленные',
    'Recently updated': 'Недавно обновлённые',
    'Curated order': 'Редакционный порядок',
    'Latest digest': 'Последний выпуск',
    'Recently added or updated guidelines': 'Новые и обновлённые рекомендации',
    'No publications yet.': 'Опубликованных записей пока нет.',
    'No published guidelines yet.': 'Опубликованных рекомендаций пока нет.',
    'No published issues yet.': 'Опубликованных выпусков пока нет.',
    'Publication details': 'Подробности публикации',
    'Publication record': 'Карточка публикации',
    'Authors': 'Авторы',
    'Journal': 'Журнал',
    'Year': 'Год',
    'Study design': 'Дизайн исследования',
    'Sample size': 'Размер выборки',
    'Population': 'Популяция',
    'Intervention': 'Вмешательство',
    'Comparator': 'Группа сравнения',
    'Follow-up': 'Наблюдение',
    'Primary endpoint': 'Первичная конечная точка',
    'Secondary endpoints': 'Вторичные конечные точки',
    'Additional details': 'Дополнительные сведения',
    'Publication date': 'Дата публикации',
    'Last reviewed': 'Последняя проверка',
    'Edition': 'Редакция',
    'Guideline status': 'Статус рекомендаций',
    'Superseding document': 'Документ, заменивший рекомендации',
    'Copy citation': 'Копировать ссылку для цитирования',
    'Citation copied.': 'Ссылка для цитирования скопирована.',
    'Select and copy the citation below.': 'Выделите и скопируйте ссылку для цитирования.',
    'English summary': 'Краткое описание на английском',
    'Draft translation': 'Черновик перевода',
    'Demonstration content': 'Демонстрационные материалы',
    'Draft preview': 'Предпросмотр черновика',
    'Language': 'Язык',
    'Back to evidence library': 'К доказательной базе',
    'Local editorial preview': 'Локальный редакционный предпросмотр',
    'Evidence for education and clinical reference. Review the original sources and applicable guidance.':
        'Материалы для обучения и справки. Сверяйтесь с оригинальными источниками и применимыми рекомендациями.',
    'Search publications': 'Поиск публикаций',
    'Trial, author, finding, DOI or PMID': 'Исследование, автор, результат, DOI или PMID',
    'Specialty': 'Специальность',
    'Clinical topic': 'Клиническая тема',
    'Publication type': 'Тип публикации',
    'Organization': 'Организация',
    'Digest issue': 'Выпуск дайджеста',
    'Sort by': 'Сортировка',
    'Newest publication': 'Сначала новые публикации',
    'Oldest publication': 'Сначала старые публикации',
    'Publication name': 'Название публикации',
    'All': 'Все',
    'Filters': 'Фильтры',
    'Advanced filters': 'Расширенные фильтры',
    'Publication view': 'Вид публикаций',
    'List': 'Список',
    'Compare': 'Сравнить',
    'View findings': 'Результаты',
    'Hide findings': 'Свернуть',
    'View publication': 'Открыть публикацию',
    'Cardiology': 'Кардиология',
    'Critical care': 'Интенсивная терапия',
    'Guidelines': 'Рекомендации',
    'Weekly digest': 'Дайджест',
    'Reset filters': 'Сбросить фильтры',
    'Expand topics': 'Развернуть темы',
    'Collapse topics': 'Свернуть темы',
    'Matches': 'Найдено',
    'No matching publications.': 'Публикации не найдены.',
    'No publications have been added to this view.': 'В этот раздел пока не добавлены публикации.',
    'Loading search and filters…': 'Загрузка поиска и фильтров…',
    'Search is temporarily unavailable. The first page is shown below.':
        'Поиск временно недоступен. Ниже показана первая страница.',
    'Previous page': 'Предыдущая страница',
    'Next page': 'Следующая страница',
    'Page': 'Страница',
    'of': 'из',
    'Other publications': 'Другие публикации',
    'Issue archive': 'Архив выпусков',
    'Previous issue': 'Предыдущий выпуск',
    'Next issue': 'Следующий выпуск',
    'Issue': 'Выпуск',
    'Manage evidence': 'Редактировать доказательную базу',
    'Search and pagination use JavaScript.':
        'Для поиска и перехода по страницам необходим JavaScript.',
}

PUBLICATION_TYPES = {
    'trial': ('Trial', 'Клиническое исследование'),
    'guideline': ('Guideline', 'Клинические рекомендации'),
    'review': ('Review', 'Обзор'),
    'observational': ('Observational study', 'Наблюдательное исследование'),
    'statement': ('Scientific statement', 'Научное заявление'),
    'other': ('Other', 'Другое'),
}
GUIDELINE_STATUSES = {
    'current': ('Current', 'Действующие'),
    'updated': ('Updated', 'Обновлённые'),
    'superseded': ('Superseded', 'Заменённые'),
    'historical': ('Historical', 'Исторические'),
    'unverified': ('Status not yet verified', 'Статус ещё не проверен'),
}
EDITORIAL_FIELDS = (
    'short_title', 'design', 'population', 'intervention', 'comparator', 'follow_up',
    'primary_endpoint', 'secondary_endpoints', 'overview', 'findings', 'relevance', 'details',
)
DETAIL_FIELDS = {
    'authors': 'Authors', 'design': 'Study design', 'sample_size': 'Sample size',
    'population': 'Population', 'intervention': 'Intervention', 'comparator': 'Comparator',
    'follow_up': 'Follow-up', 'primary_endpoint': 'Primary endpoint',
    'secondary_endpoints': 'Secondary endpoints', 'details': 'Additional details',
    'date': 'Publication date', 'reviewed': 'Last reviewed',
}
FILTERS = {
    'specialty': 'Specialty', 'topic': 'Clinical topic', 'year': 'Year',
    'design': 'Study design', 'type': 'Publication type', 'journal': 'Journal',
    'organization': 'Organization', 'status': 'Guideline status', 'issue': 'Digest issue',
}
SORTS = {
    'newest': 'Newest publication', 'oldest': 'Oldest publication', 'name': 'Publication name',
    'added': 'Recently added', 'updated': 'Recently updated',
}
TABLE_COLUMNS = ('Publication', 'Study overview', 'Key findings', 'Clinical relevance')
GUIDELINE_COLUMNS = ('Document', 'Organization and year', 'Key recommendations', 'Clinical implications')
PAGE_SIZE = 24


def esc(value):
    return escape(str(value if value is not None else ''), quote=True)


def strings(values):
    if isinstance(values, str):
        return values
    return ', '.join(str(value) for value in values or [])


def list_values(value):
    return value if isinstance(value, list) else [value] if value else []


def local(entity, key, lang):
    return (entity.get(key + '_ru') if lang == 'ru' else None) or entity.get(key, '')


def path(lang, *parts):
    return '/evidence/' + ('ru/' if lang == 'ru' else '') + ''.join(part + '/' for part in parts)


def hyperlink(url, title, css=''):
    if not url:
        return esc(title)
    style = f' class="{css}"' if css else ''
    return f'<a href="{esc(url)}"{style}>{esc(title)}</a>'


def https_url(value):
    if value:
        try:
            parsed = urlsplit(value)
            if parsed.scheme == 'https' and parsed.hostname:
                return value
        except ValueError:
            return ''
    return ''


def finding_markup(findings):
    if not findings:
        return ''
    rows = []
    for finding in findings:
        value = finding['text']
        highlight = finding.get('highlight')
        if highlight and highlight in value:
            before, after = value.split(highlight, 1)
            item = f'{esc(before)}<strong>{esc(highlight)}</strong>{esc(after)}'
        else:
            item = esc(value)
        if finding.get('strength'):
            item += f' <span class="evidence-strength">({esc(finding["strength"])})</span>'
        rows.append(f'<li>{item}</li>')
    return '<ul class="evidence-findings">' + ''.join(rows) + '</ul>'


def json_text(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')


class EvidencePages:
    def __init__(self, library, frame, lang, preview, origin):
        self.publications = library['publications']
        self.collections = library['collections']
        self.topics = library['topics']
        self.issues = library['issues']
        self.posts = library['posts']
        self.frame = frame
        self.lang = lang
        self.preview = preview
        self.origin = origin
        self.rows = {}
        self.issue_membership = defaultdict(list)
        self.related = defaultdict(set)
        self.ordered_issues = sorted(self.issues.values(), key=lambda issue: (issue.get('date') or '', issue['number']), reverse=True)
        for issue in self.ordered_issues:
            for identifier in dict.fromkeys(item for section in issue.get('sections') or [] for item in section.get('publications') or []):
                self.issue_membership[identifier].append(issue['id'])
        for record in self.publications.values():
            for related in record.get('related_publications') or []:
                if related in self.publications and related != record['id']:
                    self.related[record['id']].add(related)
                    self.related[related].add(record['id'])

    def t(self, value):
        return RUSSIAN.get(value, value) if self.lang == 'ru' else value

    def title(self, entity):
        return local(entity, 'title', self.lang)

    def labels(self, options, key):
        return options.get(key, (key, key))[self.lang == 'ru']

    def record_path(self, identifier):
        return path(self.lang, 'publications', identifier)

    def issue_path(self, identifier):
        return path(self.lang, 'weekly-digest', identifier)

    def date_text(self, value):
        if not value:
            return ''
        parsed = date.fromisoformat(value)
        if self.lang == 'ru':
            return parsed.strftime('%d.%m.%Y')
        return f'{parsed.day} {parsed.strftime("%B %Y")}'

    def editorial(self, record):
        version = record.get('ru') or {}
        if self.lang == 'en':
            return record, ''
        status = version.get('translation_status')
        if status == 'published' or (self.preview and status == 'draft'):
            localized = {**record, **{k: version[k] for k in EDITORIAL_FIELDS if version.get(k)}}
            if status == 'draft':
                return localized, self.t('Draft translation')
            if any(record.get(key) and not version.get(key) for key in ('overview', 'findings', 'relevance')):
                return localized, self.t('English summary')
            return localized, ''
        return record, self.t('English summary')

    def content_status(self, record):
        if record.get('demo'):
            return self.t('Demonstration content')
        if record.get('status') == 'draft':
            return self.t('Draft preview')
        return ''

    def intro(self, title, description='', parts=(), parent=True):
        caption = f'<p>{esc(description)}</p>' if description else ''
        crumb = ''
        if parent:
            crumb = hyperlink(path(self.lang), self.t('Back to evidence library'), 'evidence-crumb')
        return f'<section class="evidence-intro"><div>{crumb}<h1>{esc(title)}</h1>{caption}</div></section>'

    def page(self, title, description, parts, body, notice=False, noindex=False):
        preview = f'<p class="evidence-preview">{esc(self.t("Local editorial preview"))}</p>' if self.preview else ''
        if notice:
            body += ('<p class="evidence-notice">'
                     + esc(self.t('Evidence for education and clinical reference. Review the original sources and applicable guidance.'))
                     + '</p>')
        language_links = []
        for lang, label in [('en', 'EN'), ('ru', 'RU')]:
            current = ' aria-current="page"' if lang == self.lang else ''
            language_links.append(f'<a href="{path(lang, *parts)}" data-evidence-language hreflang="{lang}" lang="{lang}"{current}>{label}</a>')
        languages = f'<nav class="article-languages" aria-label="{esc(self.t("Language"))}">{"".join(language_links)}</nav>'
        html = self.frame(title, description, path(self.lang, *parts), f'<div class="evidence">{preview}{body}</div>',
                          lang=self.lang, noindex=self.preview or noindex, languages=languages)
        html = html.replace('</head>', '<link rel="stylesheet" href="/evidence/evidence.css"></head>')
        return html.replace('</body>', '<script src="/evidence/evidence.js" defer></script></body>')

    def metadata_details(self, record, version):
        entries = []
        for key, label in DETAIL_FIELDS.items():
            value = version.get(key)
            if value:
                if key in ('date', 'reviewed'):
                    value = self.date_text(value)
                entries.append((self.t(label), esc(strings(value) if isinstance(value, list) else value)))
        if record.get('doi'):
            doi = record['doi']
            entries.append(('DOI', hyperlink(f'https://doi.org/{doi}', doi)))
        if record.get('pmid'):
            pmid = record['pmid']
            entries.append(('PMID', hyperlink(f'https://pubmed.ncbi.nlm.nih.gov/{pmid}/', pmid)))
        guideline = record.get('guideline') or {}
        if guideline:
            if guideline.get('version'):
                entries.append((self.t('Edition'), esc(guideline['version'])))
            if guideline.get('reviewed') and guideline['reviewed'] != record.get('reviewed'):
                entries.append((self.t('Last reviewed'), esc(self.date_text(guideline['reviewed']))))
            replacement = self.publications.get(guideline.get('superseded_by'))
            if replacement:
                entries.append((self.t('Superseding document'),
                                hyperlink(self.record_path(replacement['id']), replacement['title'])))
        return ('<dl class="evidence-fields">' + ''.join(f'<div><dt>{esc(label)}</dt><dd>{value}</dd></div>'
                                                        for label, value in entries) + '</dl>') if entries else ''

    def source_links(self, record, include_permalink=False):
        links = []
        if https_url(record.get('url')):
            links.append(hyperlink(record['url'], self.t('Original publication')))
        if https_url(record.get('full_text_url')):
            links.append(hyperlink(record['full_text_url'], self.t('Full text')))
        if include_permalink:
            links.append(hyperlink(self.record_path(record['id']), self.t('Publication record')))
        citation = ' '.join(filter(None, [
            strings(record.get('authors')) + '.' if record.get('authors') else '',
            record['title'].rstrip('.') + '.',
            (record.get('journal') or '').rstrip('.') + '.' if record.get('journal') else '',
            (record.get('date') or '')[:4] + '.' if record.get('date') else '',
            f'https://doi.org/{record["doi"]}' if record.get('doi') else https_url(record.get('url')),
        ]))
        links.append(f'<button type="button" data-evidence-copy="{esc(citation)}" hidden>{esc(self.t("Copy citation"))}</button>'
                     f'<span class="evidence-copy-status" role="status" data-copied="{esc(self.t("Citation copied."))}" '
                     f'data-manual="{esc(self.t("Select and copy the citation below."))}"></span>'
                     f'<textarea aria-label="{esc(self.t("Copy citation"))}" readonly hidden></textarea>')
        return '<div class="evidence-links">' + ''.join(links) + '</div>'

    def related_links(self, record):
        related = [
            hyperlink(self.record_path(identifier), self.publications[identifier]['title'])
            for identifier in sorted(self.related[record['id']], key=lambda key: self.publications[key]['title'].casefold())
        ]
        posts = [hyperlink('/blog/' + slug + '/', self.posts[slug]['title'])
                 for slug in record.get('related_posts') or [] if slug in self.posts]
        blocks = []
        for label, values in [('Related publications', related), ('Related blog articles', posts)]:
            if values:
                blocks.append(f'<div><b>{esc(self.t(label))}</b><ul class="evidence-findings">'
                              + ''.join(f'<li>{value}</li>' for value in values) + '</ul></div>')
        return '<div class="evidence-related evidence-fields">' + ''.join(blocks) + '</div>' if blocks else ''

    def guideline_metadata(self, record):
        guideline = record.get('guideline') or {}
        if not guideline:
            return ''
        metadata = [
            strings(guideline.get('organizations')), (record.get('date') or '')[:4],
            local(guideline, 'document_type', self.lang), guideline.get('version'),
        ]
        line = ' · '.join(value for value in metadata if value)
        status = guideline.get('status') or 'unverified'
        return (f'<p><strong>{esc(line)}</strong></p>'
                f'<p class="evidence-guide-status" data-status="{esc(status)}">'
                f'{esc(self.labels(GUIDELINE_STATUSES, status))}</p>')

    def record_topics(self, record):
        return ', '.join(self.title(self.topics[key]) for key in record.get('topics') or [] if key in self.topics)

    def study_summary(self, record, version, level):
        guideline = record.get('guideline')
        sections = [
            ('Study overview', f'<p>{esc(version["overview"])}</p>' if version.get('overview') else ''),
            ('Key recommendations' if guideline else 'Key findings', finding_markup(version.get('findings'))),
            ('Clinical implications' if guideline else 'Clinical relevance',
             f'<p>{esc(version["relevance"])}</p>' if version.get('relevance') else ''),
        ]
        return ''.join(f'<section><h{level}>{esc(self.t(label))}</h{level}>{content}</section>'
                       for label, content in sections if content)

    def compact_row(self, record, version, name, note):
        link = self.record_path(record['id'])
        year = (record.get('date') or '')[:4]
        topic = self.record_topics(record) or self.labels(PUBLICATION_TYPES, record.get('type') or 'other')
        notices = ''.join(f'<span class="evidence-note">{esc(label)}</span>'
                          for label in (note, self.content_status(record)) if label)
        return (f'<details class="evidence-item" data-publication="{esc(record["id"])}">'
                f'<summary><strong>{esc(name)}{notices}</strong><span class="evidence-year">{esc(year)}</span>'
                f'<span class="evidence-topic">{esc(topic)}</span>'
                f'<span class="evidence-action"><span>{esc(self.t("View findings"))}</span>'
                f'<span>{esc(self.t("Hide findings"))}</span></span></summary>'
                f'<div class="evidence-summary"><h3>{hyperlink(link, record["title"])}</h3>'
                + self.guideline_metadata(record) + self.study_summary(record, version, 4)
                + hyperlink(link, self.t('View publication'), 'evidence-open') + '</div></details>')

    def row_markup(self, record, version, note, guideline_view):
        acronym = f'<div class="evidence-acronym"><strong>{esc(record["acronym"])}</strong></div>' if record.get('acronym') else ''
        title_link = hyperlink(self.record_path(record['id']), record['title'], 'evidence-title')
        authors = record.get('authors') or []
        byline = authors[0] + (' et al.' if len(authors) > 1 else '') if authors else ''
        meta = ' · '.join(filter(None, (byline, record.get('journal'), (record.get('date') or '')[:4], version.get('design'))))
        fallback = ''.join(f'<span class="evidence-note">{esc(label)}</span>' for label in (note, self.content_status(record)) if label)
        button = f'<button type="button" class="evidence-details-button" data-evidence-detail aria-expanded="false" hidden>{esc(self.t("Publication details"))}</button>'
        original_url = https_url(record.get('url'))
        original = hyperlink(original_url, self.t('Original publication')) if original_url else ''
        actions = f'<div class="evidence-row-actions">{original}{button}</div>'
        title = f'<th scope="row" role="rowheader" class="evidence-meta">{acronym}{title_link}<small>{esc(meta)}</small>{fallback}{actions}</th>'
        findings = finding_markup(version.get('findings'))
        views = GUIDELINE_COLUMNS if guideline_view else TABLE_COLUMNS
        content = [
            self.guideline_metadata(record) if guideline_view else f'<p>{esc(version.get("overview"))}</p>',
            findings, f'<p>{esc(version.get("relevance"))}</p>',
        ]
        cells = ''.join(f'<td role="cell"><b class="evidence-cell-label" aria-hidden="true">{esc(self.t(label))}</b>{value}</td>'
                        for label, value in zip(views[1:], content))
        return f'<tr role="row" class="evidence-publication">{title}{cells}</tr>'

    def search_entry(self, record):
        version, note = self.editorial(record)
        identifier = record['id']
        published = record.get('date') or ''
        publication_type = record.get('type') or 'other'
        searchable = [
            record['title'], record.get('acronym'), strings(record.get('authors')), record.get('journal'),
            published, record.get('doi'), record.get('pmid'), strings(record.get('keywords')),
            self.labels(PUBLICATION_TYPES, publication_type),
            *[self.title(self.topics[topic]) for topic in record.get('topics') or [] if topic in self.topics],
            *[self.topics[topic]['title'] for topic in record.get('topics') or [] if topic in self.topics],
            *[content.get(field) for content in [record, version]
              for field in ('short_title', 'design', 'overview', 'relevance')],
            *[finding['text'] for content in [record, version] for finding in content.get('findings') or []],
            *[self.issue_label(self.issues[issue]) + ' ' + self.title(self.issues[issue])
              for issue in self.issue_membership[identifier]],
        ]
        guideline = record.get('guideline') or {}
        fields = {
            'specialty': record.get('specialties') or [], 'topic': record.get('topics') or [],
            'year': list_values(published[:4]), 'design': list_values(record.get('design')),
            'journal': list_values(record.get('journal')), 'type': [publication_type],
            'organization': guideline.get('organizations') or [],
            'status': list_values(guideline.get('status')), 'issue': self.issue_membership[identifier],
        }
        details = self.metadata_details(record, version) + self.related_links(record) + self.source_links(record, True)
        name = record.get('acronym') or version.get('short_title') or record['title']
        entry = {
            'name': name, 'compact': self.compact_row(record, version, name, note),
            'date': published, 'added': record.get('added') or published,
            'updated': record.get('updated') or record.get('added') or published,
            'order': record.get('order'),
            'search': ' '.join(dict.fromkeys(str(value) for value in searchable if value)),
            'facets': fields,
            'row': self.row_markup(record, version, note, False),
            'details': details,
        }
        if guideline:
            entry['guideline_row'] = self.row_markup(record, version, note, True)
        return entry

    def group(self, identifier, label, tone, ids, **facets):
        return {'id': identifier, 'label': label, 'tone': tone, 'ids': list(dict.fromkeys(ids)), **facets}

    def collection_groups(self, collection):
        identifier = collection['id']
        records = [record for record in self.publications.values() if identifier in record.get('collections', ())]
        groups, assigned = [], set()
        for topic in sorted(self.topics.values(), key=lambda item: (item.get('order') or 0, self.title(item).casefold())):
            if identifier not in topic.get('collections', ()):
                continue
            ids = [record['id'] for record in records if topic['id'] in record.get('topics', ())]
            if ids:
                assigned.update(ids)
                groups.append(self.group(topic['id'], self.title(topic), topic.get('tone', 'default'), ids, topic=topic['id']))
        remaining = [record['id'] for record in records if record['id'] not in assigned]
        if remaining:
            groups.append(self.group('_other', self.t('Other publications'), 'default', remaining))
        return groups

    def digest_groups(self, issues, prefix=False):
        groups = []
        for issue in issues:
            for position, section in enumerate(issue.get('sections') or []):
                ids = [identifier for identifier in section.get('publications') or [] if identifier in self.publications]
                label = self.title(section)
                if prefix:
                    label = self.issue_label(issue) + ' · ' + label
                groups.append(self.group(f'{issue["id"]}-{position + 1}', label, 'teal', ids, issue=issue['id']))
        return groups

    def filters(self, ids, keys):
        pairs = {}
        design_labels = {record.get('design'): self.editorial(record)[0].get('design')
                         for record in self.publications.values() if record.get('design')}
        for key in keys:
            values = {value for identifier in ids for value in self.rows[identifier]['facets'][key]}
            options = []
            for value in values:
                if key == 'specialty':
                    label = self.title(self.collections[value]) if value in self.collections else value
                elif key == 'topic':
                    label = self.title(self.topics[value]) if value in self.topics else value
                elif key == 'issue':
                    label = self.issue_label(self.issues[value])
                elif key == 'type':
                    label = self.labels(PUBLICATION_TYPES, value)
                elif key == 'status':
                    label = self.labels(GUIDELINE_STATUSES, value)
                elif key == 'design':
                    label = design_labels.get(value) or value
                else:
                    label = value
                options.append((value, label))
            if options:
                pairs[key] = sorted(options, key=lambda item: item[1].casefold(), reverse=key in ('year', 'issue'))
        return pairs

    def compact_list(self, groups, ordered_ids):
        blocks = []
        for group in groups:
            members = set(group['ids'])
            items = ''.join(self.rows[identifier]['compact'] for identifier in ordered_ids if identifier in members)
            if items:
                heading = f'<h2>{esc(group["label"])}</h2>' if group['id'] != 'publications' else ''
                blocks.append(f'<section class="evidence-list">{heading}{items}</section>')
        return ''.join(blocks)

    def listing(self, groups, filter_keys, mode='standard', curated=False, navigation=''):
        matched = list(dict.fromkeys(identifier for group in groups for identifier in group['ids']))
        if not curated:
            matched.sort(key=lambda ident: (self.rows[ident]['date'], self.rows[ident]['name']), reverse=True)
        facets = self.filters(matched, filter_keys)
        controls = []
        for key, options in facets.items():
            choices = ''.join(f'<option value="{esc(value)}">{esc(label)}</option>' for value, label in options)
            controls.append(f'<label>{esc(self.t(FILTERS[key]))}<select name="{key}">'
                            f'<option value="">{esc(self.t("All"))}</option>{choices}</select></label>')
        sorts = ''.join(f'<option value="{value}">{esc(self.t(label))}</option>' for value, label in SORTS.items())
        if curated:
            sorts = f'<option value="curated">{esc(self.t("Curated order"))}</option>' + sorts
        elif any(self.rows[identifier]['order'] is not None for identifier in matched):
            sorts += f'<option value="manual">{esc(self.t("Curated order"))}</option>'
        controls.append(f'<label>{esc(self.t("Sort by"))}<select name="sort">{sorts}</select></label>')
        first = self.compact_list(groups, matched[:PAGE_SIZE])
        state = {
            'source': path(self.lang) + 'search-index.json?v=2', 'groups': groups,
            'mode': mode, 'curated': curated, 'size': PAGE_SIZE,
            'labels': {key: self.t(key) for key in [
                *TABLE_COLUMNS, *GUIDELINE_COLUMNS, 'Matches', 'Page', 'of',
                'No matching publications.', 'No publications have been added to this view.', 'Other publications',
                'Search is temporarily unavailable. The first page is shown below.',
            ]},
        }
        if not first:
            first = f'<p class="evidence-empty">{esc(self.t("No publications have been added to this view."))}</p>'
        return f'''<section data-evidence-library>
<form class="evidence-toolbar">
  <div class="evidence-search" hidden><label>{esc(self.t('Search publications'))}<input type="search" name="q" placeholder="{esc(self.t('Trial, author, finding, DOI or PMID'))}" autocomplete="off"></label>
  <button type="reset">{esc(self.t('Reset filters'))}</button></div>
  {navigation}
  <details class="evidence-advanced" hidden>
    <summary>{esc(self.t("Advanced filters"))}</summary>
    <div class="evidence-filters">{"".join(controls)}</div>
  </details>
</form>
<p data-evidence-loading role="status" hidden>{esc(self.t('Loading search and filters…'))}</p>
<div class="evidence-result-bar" hidden>
  <p data-evidence-count role="status"></p>
  <div class="evidence-view" role="group" aria-label="{esc(self.t('Publication view'))}">
    <button type="button" data-evidence-view="list" aria-pressed="true">{esc(self.t('List'))}</button>
    <button type="button" data-evidence-view="table" aria-pressed="false">{esc(self.t('Compare'))}</button>
  </div>
  <div class="evidence-result-actions" hidden><button type="button" data-evidence-expand="all">{esc(self.t('Expand topics'))}</button>
  <button type="button" data-evidence-expand="none">{esc(self.t('Collapse topics'))}</button></div>
</div>
<ul class="evidence-facets" hidden aria-label="{esc(self.t('Filters'))}"></ul>
<noscript><p>{esc(self.t('Search and pagination use JavaScript.'))}</p></noscript>
<div data-evidence-results>{first}</div>
<nav class="evidence-pagination" aria-label="{esc(self.t('Page'))}" hidden>
  <button type="button" data-evidence-page="-1">{esc(self.t('Previous page'))}</button>
  <p data-evidence-page-count></p>
  <button type="button" data-evidence-page="1">{esc(self.t('Next page'))}</button>
</nav>
<script type="application/json" data-evidence-config>{json_text(state)}</script>
</section>'''

    def issue_label(self, issue):
        return f'{self.t("Issue")} #{issue["number"]:03d}'

    def issue_caption(self, issue):
        window = ' - '.join(self.date_text(issue.get(key)) for key in ('start', 'end') if issue.get(key))
        return ' · '.join(value for value in (window, self.date_text(issue.get('date'))) if value)

    def issue_link(self, issue):
        label = self.issue_label(issue) + ' · ' + self.title(issue)
        return hyperlink(self.issue_path(issue['id']), label)

    def archive(self):
        sections = defaultdict(list)
        for issue in self.ordered_issues:
            published = issue.get('date') or ''
            year = published[:4] or self.t('Draft preview')
            sections[year].append(f'<li>{self.issue_link(issue)} <small>{esc(self.date_text(published))}</small></li>')
        if not sections:
            return f'<p>{esc(self.t("No published issues yet."))}</p>'
        years = ''.join(f'<details open><summary>{esc(year)}</summary><ul>{"".join(items)}</ul></details>'
                        for year, items in sections.items())
        return f'<section class="evidence-archive"><h2>{esc(self.t("Issue archive"))}</h2>{years}</section>'

    def collection_order(self):
        return sorted(self.collections.values(), key=lambda item: (item.get('order') or 0, item['id']))

    def landing_updates(self):
        records = list(self.publications.values())
        recent = sorted(records, key=lambda rec: (rec.get('added') or rec.get('date') or '', rec['title']), reverse=True)[:3]
        guidelines = sorted((rec for rec in records if rec.get('guideline')),
                            key=lambda rec: (rec.get('updated') or rec.get('added') or rec.get('date') or '', rec['title']),
                            reverse=True)[:3]

        def items(entries, empty):
            if not entries:
                return f'<p>{esc(self.t(empty))}</p>'
            return '<ul>' + ''.join(
                f'<li>{hyperlink(self.record_path(record["id"]), record.get("acronym") or self.editorial(record)[0].get("short_title") or record["title"])}</li>'
                for record in entries
            ) + '</ul>'

        panels = [('Recently added', items(recent, 'No publications yet.'))]
        if guidelines:
            panels.append(('Recently added or updated guidelines', items(guidelines, 'No published guidelines yet.')))
        if self.ordered_issues:
            panels.append(('Latest digest', f'<p>{self.issue_link(self.ordered_issues[0])}</p>'))
        return '<div class="evidence-updates">' + ''.join(f'<section><h2>{esc(self.t(title))}</h2>{content}</section>'
                                                        for title, content in panels) + '</div>'

    def home(self):
        title = self.t('Clinical Evidence')
        description = self.t('Landmark clinical trials, clinical guidelines and recent advances in medicine.')
        labels = {'cardiology': 'Cardiology', 'critical-care': 'Critical care',
                  'guidelines': 'Guidelines', 'weekly-digest': 'Weekly digest'}
        links = ''.join(
            hyperlink(path(self.lang, item['id']), self.t(labels.get(item['id'], self.title(item))))
            for item in self.collection_order() if item['kind'] != 'digest' or self.ordered_issues
        )
        navigation = f'<nav class="evidence-sections" aria-label="{esc(self.t("Evidence sections"))}">{links}</nav>'
        groups = [self.group('publications', self.t('Publication'), 'default', list(self.publications))]
        body = (self.intro(title, parent=False) + self.listing(groups, FILTERS, navigation=navigation)
                + self.landing_updates())
        return self.page(title, description, (), body, True)

    def collection(self, item):
        identifier = item['id']
        parts = (identifier,)
        title = self.title(item)
        description = local(item, 'description', self.lang)
        body = self.intro(title, description, parts)
        if item['kind'] == 'digest':
            if self.ordered_issues:
                body += f'<section><h2>{esc(self.t("Latest digest"))}</h2><p>{self.issue_link(self.ordered_issues[0])}</p></section>'
            body += self.archive()
            if not self.preview:
                body += f'<p class="evidence-links">{hyperlink(path(self.lang, identifier) + "feed.xml", "RSS")}</p>'
            groups = self.digest_groups(self.ordered_issues, prefix=True)
            body += self.listing(groups, ('specialty', 'topic', 'type', 'issue'), curated=True)
        elif item['kind'] == 'guidelines':
            body += self.listing(self.collection_groups(item), ('specialty', 'topic', 'year', 'organization', 'status'), 'guidelines')
        else:
            body += self.listing(self.collection_groups(item), ('topic', 'year', 'design', 'type', 'journal'))
        document = self.page(title, description, parts, body, True)
        if item['kind'] == 'digest' and not self.preview:
            feed = self.origin + path(self.lang, identifier) + 'feed.xml'
            document = document.replace('</head>', f'<link rel="alternate" type="application/rss+xml" href="{esc(feed)}"></head>', 1)
        return document

    def digest_feed(self, collection):
        rss = ElementTree.Element('rss', version='2.0')
        channel = ElementTree.SubElement(rss, 'channel')
        for key, value in (
            ('title', self.title(collection)),
            ('link', self.origin + path(self.lang, collection['id'])),
            ('description', local(collection, 'description', self.lang)),
            ('language', self.lang),
        ):
            ElementTree.SubElement(channel, key).text = value
        for issue in self.ordered_issues[:30]:
            item = ElementTree.SubElement(channel, 'item')
            url = self.origin + self.issue_path(issue['id'])
            published = datetime.combine(date.fromisoformat(issue['date']), time(), timezone.utc)
            for key, value in (
                ('title', self.issue_label(issue) + ' · ' + self.title(issue)),
                ('link', url), ('guid', url),
                ('description', local(issue, 'intro', self.lang) or self.issue_caption(issue)),
                ('pubDate', format_datetime(published, usegmt=True)),
            ):
                ElementTree.SubElement(item, key).text = value
        return ElementTree.tostring(rss, encoding='unicode', xml_declaration=True)

    def issue(self, issue):
        parts = ('weekly-digest', issue['id'])
        title = self.issue_label(issue) + ' · ' + self.title(issue)
        intro = local(issue, 'intro', self.lang)
        index = self.ordered_issues.index(issue)
        previous = self.ordered_issues[index + 1:index + 2]
        following = self.ordered_issues[index - 1:index] if index > 0 else []
        links = ''.join(hyperlink(self.issue_path(item['id']),
                                  self.t(label) + ' · ' + self.issue_label(item))
                        for label, group in [('Previous issue', previous), ('Next issue', following)] for item in group)
        status = self.content_status(issue)
        badge = f'<p class="evidence-preview">{esc(status)}</p>' if status else ''
        body = (self.intro(title, self.issue_caption(issue), parts) + badge
                + (f'<p>{esc(intro)}</p>' if intro else '')
                + self.listing(self.digest_groups([issue]), ('specialty', 'topic', 'type'), curated=True)
                + (f'<nav class="evidence-links evidence-issue-nav">{links}</nav>' if links else ''))
        return self.page(title, intro or self.issue_caption(issue), parts, body, True)

    def publication(self, record):
        version, note = self.editorial(record)
        title = record['title']
        summary = version.get('overview') or ''
        parts = ('publications', record['id'])
        short_title = record.get('acronym') or version.get('short_title') or title
        body = self.intro(short_title, title if short_title != title else '', parts)
        notices = ''.join(f'<p class="evidence-preview">{esc(label)}</p>'
                          for label in (self.content_status(record), note) if label)
        design = version.get('design') or self.labels(PUBLICATION_TYPES, record.get('type') or 'other')
        metadata = ' · '.join(filter(None, ((record.get('date') or '')[:4], design, self.record_topics(record))))
        body += f'<article class="evidence-record"><p class="evidence-byline">{esc(metadata)}</p>' + notices
        body += self.guideline_metadata(record) + self.study_summary(record, version, 2)
        body += self.metadata_details(record, version) + self.related_links(record) + self.source_links(record) + '</article>'
        return self.page(title, summary or title, parts, body, True)

    def editor(self):
        parts = ('edit',)
        title = self.t('Manage evidence')
        description = ('Управление публикациями, темами, рекомендациями и дайджестами.'
                       if self.lang == 'ru' else 'Manage publications, topics, guidelines and digest issues.')
        branch = 'clinical-evidence-review' if self.preview else 'main'
        editor_url = 'https://app.pagescms.org/github/daahhay/mysite/' + branch
        link_label = 'Открыть Pages CMS' if self.lang == 'ru' else 'Open Pages CMS'
        text = ('Выберите клиническую доказательную базу в меню Pages CMS. Добавьте запись как черновик, '
                'проверьте источники, затем отметьте запись проверенной перед публикацией.'
                if self.lang == 'ru' else
                'Choose Clinical Evidence in Pages CMS. Save new records as drafts, check the original sources, '
                'and mark each record verified after editorial review.')
        body = self.intro(title, description, parts) + f'<p>{esc(text)}</p>' + hyperlink(editor_url, link_label, 'button')
        return self.page(title, description, parts, body, noindex=True)

    def render(self):
        self.rows = {identifier: self.search_entry(record) for identifier, record in self.publications.items()}
        home = path(self.lang).lstrip('/')
        pages = {home + 'index.html': self.home(), home + 'search-index.json': json_text(self.rows)}
        pages[home + 'edit/index.html'] = self.editor()
        for item in self.collection_order():
            pages[home + item['id'] + '/index.html'] = self.collection(item)
            if item['kind'] == 'digest' and not self.preview:
                pages[home + item['id'] + '/feed.xml'] = self.digest_feed(item)
        for identifier, record in self.publications.items():
            pages[home + 'publications/' + identifier + '/index.html'] = self.publication(record)
        for identifier, issue in self.issues.items():
            pages[home + 'weekly-digest/' + identifier + '/index.html'] = self.issue(issue)
        return pages


def render_evidence(library, frame, preview=False, origin='https://tamerlanerdniev.ru'):
    pages = {}
    for lang in ('en', 'ru'):
        pages.update(EvidencePages(library, frame, lang, preview, origin).render())
    return pages
