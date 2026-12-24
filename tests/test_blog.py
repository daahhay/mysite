import importlib.util
import json
from pathlib import Path
import tempfile
import subprocess
import unittest

SPEC = importlib.util.spec_from_file_location('blog', Path(__file__).resolve().parents[1] / 'scripts/build_blog.py')
blog = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(blog)


class BlogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'source'
        (self.root / 'content/blog').mkdir(parents=True)
        (self.root / 'blog').mkdir()
        (self.root / 'Pics').mkdir()
        (self.root / 'Pics/avatar.jpg').write_bytes(b'portrait')
        (self.root / 'index.html').write_text('Existing CV remains intact')
        self.out = Path(self.temp.name) / 'output'

    def write_post(self, name='one', **overrides):
        post = dict(title='A clinical note', slug=name, published=True, date='2026-10-31', excerpt='A short introduction', category='Cardiology', body='<h2>[[anchor:section-1]]Overview</h2><p>A paragraph with an <a href="https://example.org/">external link</a>.</p><img src="/media/blog/figure.png" alt="Figure">', sections=[], references=[])
        post.update(overrides)
        (self.root / 'content/blog' / (name + '.json')).write_text(json.dumps(post))
        return post

    def test_cv_and_clinical_navigation_stay_separate(self):
        for file in ('index.html', 'main_ru.html'):
            page = (Path(__file__).resolve().parents[1] / file).read_text()
            self.assertNotRegex(page, r'href="(?:https?://(?:www[.])?tamerlanerdniev[.]ru)?/(?:blog|calculators|evidence|drugs)(?:/|")')
            self.assertNotIn('Edniev', page)
            self.assertIn('<strong>Erdniev T</strong>', page)
            self.assertNotIn('id="image-loader"', page)
            self.assertNotIn('class="interests"', page)
            self.assertNotIn('/edit/', page)
            self.assertIn('class="profile-links"', page)
        editors = {
            '/blog/': '/blog/edit/', '/blog/article/': '/blog/edit/',
            '/calculators/': 'https://app.pagescms.org/github/daahhay/mysite/main/collection/calculator_areas',
            '/drugs/': '/drugs/edit/', '/drugs/propofol/': '/drugs/edit/',
            '/evidence/': '/evidence/edit/',
        }
        for path, target in editors.items():
            page = blog.frame('Library', '', path, '')
            for section in ('blog', 'calculators', 'drugs', 'evidence'):
                self.assertIn(f'href="{blog.ORIGIN}/{section}/"', page)
            self.assertNotRegex(page, r'href="(?:https?://(?:www[.])?tamerlanerdniev[.]ru)?/(?:index[.]html|main_ru[.]html)?"')
            footer = page.split('<footer', 1)[1]
            self.assertIn(f'href="{target}"', footer)
            self.assertNotRegex(footer, 'scholar.google.com|orcid.org|linkedin.com')
        self.assertIn('main/collection/posts', blog.editor_page())

    def test_article_cover_and_inline_figure_survive_rendering(self):
        self.write_post(cover='/media/blog/original.png', cover_alt='Original cover')
        posts = blog.load_posts(self.root)
        card, article = blog.index_page(posts), blog.article_page(posts[0])
        for page in [card, article]:
            self.assertIn('src="/media/blog/original.png" alt="Original cover"', page)
        self.assertIn('src="/media/blog/figure.png"', article)
        self.assertIn('data-topic="Cardiology"', card)
        self.assertIn('id="more-filters"', card)

    def test_inline_translation_is_one_listing_with_two_versions(self):
        self.write_post('original', language='ru', translation=dict(published=True, slug='existing-english-address', title='English title', excerpt='English introduction', body='<p>English body</p>'))
        blog.build(self.root, self.out)
        index = (self.out / 'blog/index.html').read_text()
        self.assertIn('>1 article</p>', index)
        self.assertEqual(index.count('class="post-card"'), 2)
        self.assertEqual(index.count(' hidden data-topics='), 1)
        english = (self.out / 'blog/existing-english-address/index.html').read_text()
        self.assertIn('English body', english)
        self.assertIn('href="/blog/original/"', english)
        self.write_post('original', language='ru', translation=dict(published=False, title='Unpublished translation', excerpt='Draft', body='Draft'))
        blog.build(self.root, self.out)
        self.assertNotIn('Unpublished translation', (self.out / 'blog/index.html').read_text())
        self.assertFalse((self.out / 'blog/existing-english-address').exists())

    def test_article_translations_link_both_directions(self):
        self.write_post('english', language='en')
        self.write_post('russian', language='ru', translation_of='english', title='Русская статья', body='<p>Русский текст</p>')
        blog.build(self.root, self.out)
        for slug, lang, other in [('english','en','russian'),('russian','ru','english')]:
            page = (self.out / f'blog/{slug}/index.html').read_text()
            self.assertIn('class="article-languages"', page)
            self.assertIn(f'hreflang="{lang}" aria-current="page"', page)
            self.assertIn(f'href="/blog/{other}/"', page)
            self.assertIn('rel="alternate" hreflang=', page)
            self.assertIn(f'<html lang="{lang}">', page)
        self.assertIn('Русский текст', (self.out / 'blog/russian/index.html').read_text())
        self.assertNotIn('Русский текст', (self.out / 'blog/english/index.html').read_text())

    def test_draft_or_removed_translation_has_no_switcher(self):
        self.write_post('english', translation_of='russian')
        self.write_post('russian', language='ru', published=False, translation_of='english')
        blog.build(self.root, self.out)
        page = (self.out / 'blog/english/index.html').read_text()
        self.assertNotIn('class="article-languages"', page)
        self.assertNotIn('/blog/russian/', page)
        (self.root / 'content/blog/russian.json').unlink()
        self.assertEqual(blog.translation_pairs(blog.load_posts(self.root)), {})

    def test_rejects_conflicting_and_same_language_translations(self):
        self.write_post('english')
        self.write_post('russian', translation_of='english')
        with self.assertRaisesRegex(ValueError, 'other language'):
            blog.translation_pairs(blog.load_posts(self.root))
        self.write_post('russian', language='ru', translation_of='english')
        self.write_post('another', language='ru', translation_of='english')
        with self.assertRaisesRegex(ValueError, 'More than one translation'):
            blog.translation_pairs(blog.load_posts(self.root))

    def test_builds_real_documents_and_preserves_cv(self):
        self.write_post(references=[{'title': 'Reference', 'url': 'https://example.org/research'}])
        self.write_post('older', date='2026-09-01')
        blog.build(self.root, self.out)
        self.assertEqual((self.out / 'index.html').read_text(), 'Existing CV remains intact')
        page = (self.out / 'blog/one/index.html').read_text()
        self.assertIn('id="section-1"', page)
        self.assertIn('href="#section-1"', page)
        self.assertIn('/blog/older/', page)
        self.assertIn('https://example.org/research', page)
        self.assertIn('https://tamerlanerdniev.ru/blog/one/', page)
        self.assertNotIn('/blog/', (self.out / 'sitemap.xml').read_text())
        self.assertIn('value="Cardiology"', (self.out / 'blog/index.html').read_text())
        self.assertTrue((self.out / 'Pics/avatar.jpg').exists())

    def test_no_blocking_loading_screen(self):
        self.write_post()
        for name in ('index.html', 'main_ru.html'):
            (self.root / name).write_text('<html><head></head><body>CV</body></html>')
        blog.build(self.root, self.out)
        overlays = {
            page.relative_to(self.out).as_posix()
            for page in self.out.rglob('*.html')
            if '<dialog id="image-loader"' in page.read_text()
        }
        self.assertEqual(overlays, set())

    def test_drafts_excluded_from_all_public_output_and_unpublish_cleans(self):
        self.write_post('private-draft', published=False, title='Draft marker')
        self.write_post()
        blog.build(self.root, self.out)
        self.assertFalse((self.out / 'blog/private-draft').exists())
        self.assertFalse((self.out / 'content').exists())
        self.assertNotIn('Draft marker', (self.out / 'blog/index.html').read_text())
        self.assertNotIn('private-draft', (self.out / 'sitemap.xml').read_text())
        self.write_post(published=False)
        blog.build(self.root, self.out)
        self.assertFalse((self.out / 'blog/one').exists())
        self.assertIn('No articles yet', (self.out / 'blog/index.html').read_text())

    def test_draft_preview_explicit_and_not_indexable(self):
        self.write_post(published=False)
        blog.build(self.root, self.out, include_drafts=True)
        page = (self.out / 'blog/one/index.html').read_text()
        self.assertIn('LOCAL PREVIEW', page)
        self.assertIn('name="robots" content="noindex"', page)

    def test_rich_html_strips_active_content_and_keeps_formatting(self):
        parser = blog.ArticleHTML()
        parser.feed('<h2>Safe <em>title</em></h2><script>alert(1)</script><img src="javascript:alert(1)" onerror="alert(2)"><a href="jav&#97;script:alert(3)">bad link</a><p style="color:red" onclick="alert(4)">Text</p><iframe src="https://evil.example">evil</iframe><table><tr><td>cell</td></tr></table>')
        result = parser.finish()
        for bad in ('<script', 'alert(', 'onerror', 'onclick', 'javascript:', '<iframe', 'style=', 'evil'):
            self.assertNotIn(bad, result)
        self.assertIn('<em>title</em>', result)
        self.assertIn('<div class="table-wrap"><table>', result)
        self.assertEqual(parser.toc, [['section-1', 'Safe title', 2]])

    def test_media_embeds_and_untrusted_provider_fallback(self):
        self.assertIn('youtube-nocookie.com/embed/abcdefghijk', blog.video_block('https://youtu.be/abcdefghijk'))
        self.assertIn('youtube-nocookie.com/embed/abcdefghijk', blog.video_block('https://www.youtube.com/watch?v=abcdefghijk&t=20'))
        self.assertIn('player.vimeo.com/video/12345?h=abc123', blog.video_block('https://vimeo.com/12345/abc123'))
        self.assertIn('<video controls', blog.video_block('https://example.org/movie.mp4'))
        self.assertIn('Watch video', blog.video_block('https://example.org/video'))
        self.assertNotIn('<iframe', blog.video_block('https://youtube.com.evil.example/watch?v=abcdefghijk'))
        self.assertEqual(blog.video_block('javascript:alert(1)'), '')
        self.assertEqual(blog.safe_url('//evil.example/image.jpg', media=True), '')

    def test_rejects_invalid_slugs_duplicate_addresses_and_dates(self):
        for invalid in ('../escape', 'edit', 'two words', 'Uppercase'):
            self.write_post(slug=invalid)
            with self.assertRaises(ValueError):
                blog.load_posts(self.root)
        self.write_post(date='not-a-date')
        with self.assertRaises(ValueError):
            blog.load_posts(self.root)
        self.write_post()
        self.write_post('two', slug='one')
        with self.assertRaises(ValueError):
            blog.load_posts(self.root)

    def test_escapes_metadata_and_embeds_multiple_sections(self):
        self.write_post(title='<script>bad()</script>', sections=[{'title': 'A video', 'anchor': 'section-2', 'video_url': 'https://youtu.be/abcdefghijk', 'video_caption': '<script>unsafe</script>'}, {'title': 'Another section', 'anchor': 'section-3', 'body': '<p>More text</p>'}])
        blog.build(self.root, self.out)
        page = (self.out / 'blog/one/index.html').read_text()
        self.assertNotIn('<script>bad', page)
        self.assertIn('&lt;script&gt;bad()', page)
        self.assertIn('youtube-nocookie.com/embed/abcdefghijk', page)
        self.assertIn('href="#section-3"', page)
        self.assertIn('More text', page)

    def test_uploaded_video_and_image_paths(self):
        self.write_post(cover='/media/blog/cover.jpg', cover_alt='Cover description', sections=[{'title': 'A clip', 'video_file': '/media/blog/clip.mp4'}])
        blog.build(self.root, self.out)
        page = (self.out / 'blog/one/index.html').read_text()
        self.assertIn('src="/media/blog/cover.jpg" alt="Cover description"', page)
        self.assertIn('playsinline src="/media/blog/clip.mp4"', page)

    def test_heading_one_is_preserved_and_linked_in_contents(self):
        self.write_post(body='<h1>[[anchor:section-1]]Major <em>heading</em></h1><p>Text</p><h2>[[anchor:section-2]]Smaller heading</h2>')
        post = blog.load_posts(self.root)[0]
        self.assertIn('<h1 id="section-1">Major <em>heading</em></h1>', post['body_html'])
        self.assertEqual(post['toc'], [['section-1', 'Major heading', 1], ['section-2', 'Smaller heading', 2]])


    def test_permanent_heading_anchors_survive_insertion_rename_and_reordering(self):
        post = self.write_post(body='<h2>First</h2><p>Text</p><h3>Second</h3>',
                               sections=[{'title': 'Third', 'body': '<h3>Nested</h3>'}])
        self.assertEqual(blog.stamp_article_anchors(post, legacy=True),
                         ['section-1', 'section-2', 'section-3', 'section-4'])
        post['body'] = '<h2>Inserted</h2>' + post['body'].replace('Second', 'Renamed')
        post['sections'].insert(0, {'title': 'New extra section'})
        first = blog.stamp_article_anchors(post)
        self.assertEqual(first[1:3], ['section-1', 'section-2'])
        self.assertEqual(first[-2:], ['section-3', 'section-4'])
        self.assertEqual(first, blog.stamp_article_anchors(post))
        self.assertEqual(len(set(first)), len(first))
        self.write_post(**post)
        page = blog.article_page(blog.load_posts(self.root)[0])
        self.assertIn('<h3 id="section-2">Renamed</h3>', page)
        self.assertIn('href="#section-2">Renamed</a>', page)
        self.assertIn('<h2 id="section-3">Third</h2>', page)
        self.assertNotIn('[[anchor:', page)
        self.assertIn(f'id="{first[0]}"', page)

    def test_read_only_git_history_keeps_new_links_after_edits(self):
        def git(*args):
            subprocess.run(['git', '-C', str(self.root), *args], check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        def save(body):
            self.write_post(body=body)
            git('add', 'content/blog/one.json')
            git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.org',
                'commit', '-m', 'Edit fixture')
            return {label: anchor for anchor, label, _ in blog.load_posts(self.root)[0]['toc']}

        git('init')
        first_body = '<h2>Original heading</h2><p>This unchanged paragraph identifies the section.</p>'
        first = save(first_body)
        original = first['Original heading']
        changed = save('<h2>New heading</h2><p>New text.</p>' + first_body.replace('Original heading', 'Renamed heading'))
        self.assertEqual(changed['Renamed heading'], original)
        self.assertNotEqual(changed['New heading'], original)
        self.assertEqual(changed, {label: anchor for anchor, label, _ in blog.load_posts(self.root)[0]['toc']})
        self.assertNotIn('[[anchor:', (self.root / 'content/blog/one.json').read_text())
        save('<h2>New heading</h2><p>New text.</p>')
        recreated = save('<h2>New heading</h2><p>New text.</p>' + first_body)
        self.assertNotEqual(recreated['Original heading'], original)

    def test_fourth_level_heading_gets_anchor_without_renumbering_existing_links(self):
        post = self.write_post(body='<h2>First</h2><h4>Detail</h4><p>Text</p><h3>Second</h3>')
        anchors = blog.stamp_article_anchors(post, legacy=True)
        self.assertEqual([anchors[0], anchors[2]], ['section-1', 'section-2'])
        self.assertRegex(anchors[1], r'^heading-[a-f0-9]{16}$')
        self.write_post(**post)
        page = blog.article_page(blog.load_posts(self.root)[0])
        self.assertIn(f'<h4 id="{anchors[1]}">Detail</h4>', page)
        self.assertNotIn(f'href="#{anchors[1]}"', page)
        self.assertIn('<h3 id="section-2">Second</h3>', page)
        self.assertNotIn('[[anchor:', page)

    def test_duplicate_permanent_anchor_prevents_misdirected_links(self):
        self.write_post(body='<h2>[[anchor:section-1]]Original</h2>'
                             '<h2>[[anchor:section-1]]Copied</h2>')
        with self.assertRaisesRegex(ValueError, 'Duplicate permanent heading anchor'):
            blog.load_posts(self.root)

    def test_translated_heading_links_have_independent_ids(self):
        self.write_post(body='<h2>[[anchor:section-1]]English</h2>',
                        translation={'published': True, 'title': 'Русский текст',
                                     'excerpt': 'Введение',
                                     'body': '<h2>[[anchor:section-1]]Русский</h2>'})
        posts = {post['slug']: post for post in blog.load_posts(self.root)}
        self.assertEqual(posts['one']['toc'], [['section-1', 'English', 2]])
        self.assertEqual(posts['one-ru']['toc'], [['section-1', 'Русский', 2]])

    def test_article_reading_aids_and_localized_takeaways(self):
        self.write_post(
            excerpt='https://doi.org/10.1000/article',
            takeaways=['A <summary> & more'],
            body='<blockquote><p><strong>Caution.</strong> Check the source.</p></blockquote>',
            translation={'published': True, 'title': 'Название', 'excerpt': 'Введение',
                         'takeaways': ['Краткое содержание'],
                         'body': '<blockquote><p>Внимание. См. источник.</p></blockquote>'},
        )
        self.write_post('other', title='Another article')
        tools = self.root / 'content/calculators'
        tools.mkdir()
        (tools / 'cardiac-test.json').write_text(json.dumps({'title': 'Example tool', 'areas': ['cardiology']}))
        blog.build(self.root, self.out)
        english = (self.out / 'blog/one/index.html').read_text()
        russian = (self.out / 'blog/one-ru/index.html').read_text()
        self.assertIn('href="https://doi.org/10.1000/article">Original publication</a>', english)
        self.assertIn('A &lt;summary&gt; &amp; more', english)
        self.assertIn('Краткое содержание', russian)
        self.assertNotIn('Краткое содержание', english)
        self.assertIn('href="/blog/other/"', english)
        self.assertNotIn('href="/blog/other/"', russian)
        for page in (english, russian):
            self.assertIn('class="article-callout caution"', page)
            self.assertIn('href="#takeaways"', page)
            self.assertIn('href="/calculators/cardiac-test/"', page)
            self.assertIn('/blog/reading.js', page)
            self.assertIn('/blog/reading.css', page)

    def test_colored_words_and_three_level_contents(self):
        self.write_post(body='<h1>[[anchor:section-1]]First</h1><h2>[[anchor:section-2]]Second</h2><h3>[[anchor:section-3]][color=#357]Third[/color]</h3><p>Before [color=#305E9C]blue &amp; safe[/color] after.</p><span style="color:#abc;background:url(evil)">More</span>')
        post = blog.load_posts(self.root)[0]
        page = blog.article_page(post)
        self.assertEqual([entry[2] for entry in post['toc']], [1, 2, 3])
        self.assertIn('<li class="toc-level-3"><a href="#section-3">Third</a>', page)
        self.assertIn('Before <span style="color:#305E9C">blue &amp; safe</span> after.', page)
        self.assertIn('<span style="color:#abc">More</span>', page)
        self.assertNotIn('url(evil)', page)
        self.assertIn('id="palette"', blog.editor_page())

    def test_topics_and_tags_round_trip_and_old_articles_still_work(self):
        self.write_post(topics=[' Critical care ', 'cardiology', 'Critical care'], tags=['echo', '#ultrasound', 'ECHO', 'Русский тег'])
        self.write_post('legacy')
        posts = blog.load_posts(self.root)
        post = next(p for p in posts if p['slug'] == 'one')
        self.assertEqual(post['topics'], ['Cardiology', 'Critical care'])
        self.assertEqual(post['tags'], ['echo', 'ultrasound', 'Русский тег'])
        legacy = next(p for p in posts if p['slug'] == 'legacy')
        self.assertEqual(legacy['topics'], ['Cardiology'])
        self.assertEqual(legacy['tags'], [])
        blog.build(self.root, self.out)
        index = (self.out / 'blog/index.html').read_text()
        page = (self.out / 'blog/one/index.html').read_text()
        self.assertIn('id="article-tag"', index)
        self.assertIn('value="Critical care"', index)
        self.assertIn('value="ultrasound"', index)
        self.assertIn('/blog/?topic=Critical+care', page)
        self.assertIn('/blog/?tag=ultrasound', page)
        self.assertIn('data-tags=', index)

    def test_taxonomy_is_escaped_and_accepts_comma_separated_legacy_input(self):
        self.write_post(tags='echo, ultrasound, echo', topics=['<script>alert(1)</script>'])
        post = blog.load_posts(self.root)[0]
        self.assertEqual(post['tags'], ['echo', 'ultrasound'])
        rendered = blog.index_page([post])
        self.assertNotIn('<script>alert', rendered)
        self.assertIn('&lt;script&gt;', rendered)


if __name__ == '__main__':
    unittest.main()
