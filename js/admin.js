import { ROOT_ID } from './config.js';
import * as api from './api.js';
import { byId, element, on, show, text } from './dom.js';
import { descendantsOf, depthOf } from './layout.js';

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' });
};

export function createAdmin({ graph, reloadTree, navigate }) {
  let isAdmin = false;
  let editingNode = null;
  let editingArticle = null;
  let articles = [];

  /* ---------- доступ ---------- */

  function setAdmin(enabled) {
    isAdmin = enabled;
    document.body.dataset.role = enabled ? 'admin' : 'guest';
    document.body.classList.toggle('admin-mode', enabled);

    show(byId('adminPanel'), enabled);
    show(byId('adminNodeActions'), enabled && graph.selectedId !== ROOT_ID);
    show(byId('articleEditor'), enabled);

    text(byId('menuLogoutButton'), enabled ? 'Выйти из профиля' : 'Войти');

    if (!enabled) {
      resetNodeForm();
      resetArticleForm();
    }

    graph.render();
    if (document.body.dataset.page === 'articles') renderArticles();
  }

  function openLogin() {
    show(byId('loginDialog'), true);
    text(byId('loginStatus'), '');
    byId('emailInput').value = '';
    byId('passwordInput').value = '';
    byId('emailInput').focus();
  }

  function closeLogin() {
    show(byId('loginDialog'), false);
    byId('loginForm').reset();
    text(byId('loginStatus'), '');
  }

  async function handleLogin(event) {
    event.preventDefault();

    const button = byId('loginForm').querySelector('button[type="submit"]');
    button.disabled = true;
    text(byId('loginStatus'), '');

    try {
      const session = await api.signIn(byId('emailInput').value.trim(), byId('passwordInput').value);

      if (!api.isAdminSession(session)) {
        await api.signOut();
        text(byId('loginStatus'), 'У этой учётной записи нет прав администратора.');
        return;
      }

      closeLogin();
      setAdmin(true);
    } catch (error) {
      text(byId('loginStatus'), error.message);
    } finally {
      button.disabled = false;
    }
  }

  async function handleLogout() {
    try {
      await api.signOut();
      setAdmin(false);
      text(byId('adminStatus'), '');
    } catch (error) {
      text(byId('adminStatus'), error.message);
    }
  }

  /* ---------- узлы ---------- */

  function resetNodeForm() {
    editingNode = null;
    byId('nodeForm').reset();
    text(byId('nodeFormTitle'), 'Новый узел');
    text(byId('saveNodeButton'), 'Добавить');
    show(byId('cancelNodeButton'), false);
  }

  async function submitNode(event) {
    event.preventDefault();
    if (!isAdmin) return;

    const label = byId('nodeLabel').value.trim();
    const info = byId('nodeInfo').value.trim();
    const button = byId('saveNodeButton');

    if (!label) {
      text(byId('adminStatus'), 'Нужно название.');
      return;
    }

    button.disabled = true;
    let savedId = editingNode;

    try {
      if (editingNode) {
        await api.updateNode(editingNode, { label, info });
      } else {
        savedId = `node-${crypto.randomUUID()}`;
        const parent = graph.index.byId.has(graph.selectedId) ? graph.selectedId : ROOT_ID;
        await api.insertNode({ id: savedId, parent, label, info });
      }

      resetNodeForm();
      await reloadTree();
      if (savedId) graph.select(savedId);
      text(byId('adminStatus'), 'Сохранено.');
    } catch (error) {
      text(byId('adminStatus'), error.message);
    } finally {
      button.disabled = false;
    }
  }

  function startEditNode() {
    const node = graph.index.byId.get(graph.selectedId);
    if (!isAdmin || !node || node.id === ROOT_ID) return;

    editingNode = node.id;
    byId('nodeLabel').value = node.label;
    byId('nodeInfo').value = node.info || '';
    text(byId('nodeFormTitle'), 'Правка узла');
    text(byId('saveNodeButton'), 'Сохранить');
    show(byId('cancelNodeButton'), true);
    byId('nodeLabel').focus();
  }

  async function removeBranch() {
    const node = graph.index.byId.get(graph.selectedId);
    if (!isAdmin || !node || node.id === ROOT_ID) return;
    if (!confirm(`Удалить «${node.label}» вместе с вложенными узлами?`)) return;

    const ids = [...descendantsOf(node.id, graph.index)];
    const ordered = ids.sort((a, b) => {
      const first = graph.index.byId.get(a);
      const second = graph.index.byId.get(b);
      return depthOf(second || { id: b }, graph.index) - depthOf(first || { id: a }, graph.index);
    });

    try {
      for (const id of ordered) {
        await api.deleteNodes([id]);
        graph.expanded.delete(id);
      }

      graph.selectedId = ROOT_ID;
      await reloadTree();
      graph.select(ROOT_ID);
      text(byId('adminStatus'), 'Ветка удалена.');
    } catch (error) {
      text(byId('adminStatus'), error.message);
    }
  }

  /* ---------- статьи ---------- */

  function resetArticleForm() {
    editingArticle = null;
    byId('articleForm').reset();
    text(byId('articleFormHeading'), 'Новая статья');
    text(byId('saveArticleButton'), 'Опубликовать');
    show(byId('cancelArticleButton'), false);
  }

  function renderArticles() {
    const list = byId('articlesList');
    list.replaceChildren();

    if (!articles.length) {
      list.append(element('p', 'article__empty', 'Статей пока нет.'));
      return;
    }

    for (const article of articles) {
      const card = element('article', 'article');

      const title = element('h2', 'article__title', article.title);
      const date = element('p', 'article__date', formatDate(article.updatedAt));
      const body = element('p', 'article__text', article.content);

      card.append(title);
      if (date.textContent) card.append(date);
      card.append(body);

      if (isAdmin) {
        const actions = element('div', 'actions');

        const edit = element('button', 'btn', 'Изменить');
        edit.type = 'button';
        edit.addEventListener('click', () => {
          editingArticle = article.id;
          byId('articleTitle').value = article.title;
          byId('articleContent').value = article.content;
          text(byId('articleFormHeading'), 'Правка статьи');
          text(byId('saveArticleButton'), 'Сохранить');
          show(byId('cancelArticleButton'), true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });

        const remove = element('button', 'btn btn--danger', 'Удалить');
        remove.type = 'button';
        remove.addEventListener('click', async () => {
          if (!confirm(`Удалить «${article.title}»?`)) return;

          try {
            await api.deleteArticle(article.id);
            await loadArticles();
          } catch (error) {
            text(byId('articleStatus'), error.message);
          }
        });

        actions.append(edit, remove);
        card.append(actions);
      }

      list.append(card);
    }
  }

  async function loadArticles() {
    const list = byId('articlesList');
    list.replaceChildren(element('p', 'article__empty', 'Загружаю статьи…'));

    try {
      articles = await api.fetchArticles();
      renderArticles();
    } catch (error) {
      list.replaceChildren(element('p', 'article__empty', `Ошибка загрузки: ${error.message}`));
    }
  }

  async function submitArticle(event) {
    event.preventDefault();
    if (!isAdmin) return;

    const title = byId('articleTitle').value.trim();
    const content = byId('articleContent').value.trim();

    if (!title || !content) {
      text(byId('articleStatus'), 'Нужны заголовок и текст.');
      return;
    }

    const button = byId('saveArticleButton');
    if (button.disabled) return;
    button.disabled = true;

    try {
      if (editingArticle) {
        await api.updateArticle(editingArticle, { title, content });
      } else {
        await api.insertArticle({ id: `article-${crypto.randomUUID()}`, title, content });
      }

      resetArticleForm();
      text(byId('articleStatus'), 'Статья сохранена.');
      await loadArticles();
    } catch (error) {
      text(byId('articleStatus'), error.message);
    } finally {
      button.disabled = false;
    }
  }

  /* ---------- связка ---------- */

  on(byId('loginForm'), 'submit', handleLogin);
  on(byId('closeLoginButton'), 'click', closeLogin);
  on(byId('loginDialog'), 'click', (event) => {
    if (event.target === byId('loginDialog')) closeLogin();
  });

  on(byId('nodeForm'), 'submit', submitNode);
  on(byId('cancelNodeButton'), 'click', resetNodeForm);
  on(byId('editNodeButton'), 'click', startEditNode);
  on(byId('deleteNodeButton'), 'click', removeBranch);

  on(byId('articleForm'), 'submit', submitArticle);
  on(byId('cancelArticleButton'), 'click', resetArticleForm);

  document.querySelectorAll('[data-back]').forEach((button) => {
    on(button, 'click', () => navigate('tree'));
  });

  return {
    setAdmin,
    openLogin,
    logout: handleLogout,
    loadArticles,
    renderArticles,
    isAdmin: () => isAdmin,
  };
}
