
(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  const names = {
    boys_planet: 'BOYS PLANET',
    wild_idol: '극한데뷔 야생돌'
  };

  const cfg = window.CALENDAR_CONFIG || {};
  const online = !!(
    cfg.supabaseUrl &&
    cfg.supabaseAnonKey &&
    window.supabase
  );

  const db = online
    ? window.supabase.createClient(
        cfg.supabaseUrl,
        cfg.supabaseAnonKey,
        {
          auth: {
            storageKey: 'sb-' +
              new URL(cfg.supabaseUrl).hostname.split('.')[0] +
              '-auth-token'
          }
        }
      )
    : null;

  const localKey = 'gunwook-episode-archive-demo-v1';

  let program = 'boys_planet';
  let episode = null;
  let episodeTab = 'main';
  let videos = [];
  let authenticated = false;

  const msg = (id, value) => {
    $(id).textContent = value;
  };

  const isBehind = v => v.video_type === 'behind' && v.is_episode_behind === true;
  const isSpecial = v => v.video_type === 'behind' && !isBehind(v);

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function button(text, className, action) {
    const b = element('button', className, text);
    b.type = 'button';
    b.onclick = action;
    return b;
  }

  // Google Drive link parser
  function drivePreview(url) {
    try {
      const u = new URL(url);

      if (
        u.protocol !== 'https:' ||
        u.hostname !== 'drive.google.com'
      ) return null;

      const match = u.pathname.match(
        /^\/file\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/
      );

      const id = match
        ? match[1]
        : u.searchParams.get('id');

      if (!/^[a-zA-Z0-9_-]+$/.test(id || '')) {
        return null;
      }

      const preview = new URL(
        'https://drive.google.com/file/d/' +
        id + '/preview'
      );

      const resourceKey = u.searchParams.get('resourcekey');

      if (resourceKey) {
        preview.searchParams.set('resourcekey', resourceKey);
      }

      return preview.href;
    } catch {
      return null;
    }
  }

  // Keep previously registered YouTube videos playable.
  function youtubePreview(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:') return null;
      const host = u.hostname.replace(/^www\./, '');
      let id = null;

      if (host === 'youtu.be') {
        id = u.pathname.split('/')[1];
      } else if (
        ['youtube.com', 'm.youtube.com',
         'youtube-nocookie.com'].includes(host)
      ) {
        id = u.pathname === '/watch'
          ? u.searchParams.get('v')
          : /^\/(shorts|embed|live)\//.test(u.pathname)
            ? u.pathname.split('/')[2]
            : null;
      }

      return /^[a-zA-Z0-9_-]{11}$/.test(id || '')
        ? 'https://www.youtube-nocookie.com/embed/' +
          id + '?rel=0&playsinline=1'
        : null;
    } catch {
      return null;
    }
  }

  const loadLocal = () => {
    try {
      return JSON.parse(localStorage.getItem(localKey)) || [];
    } catch {
      return [];
    }
  };

  const saveLocal = () => {
    localStorage.setItem(localKey, JSON.stringify(videos));
  };

  // Admin input setup
  const urlInput = $('archiveUrlInput');

  urlInput.placeholder =
    'Google Drive 또는 YouTube 링크';

  const urlLabel = urlInput.closest('label');

  if (urlLabel) {
    urlLabel.replaceChildren(
      document.createTextNode('영상 링크 (Google Drive / YouTube)'),
      urlInput
    );
  }

  const typeInput = $('archiveTypeInput');
  typeInput.replaceChildren(...[
    ['episode', '본편'], ['behind', '비하인드'], ['special', 'SPECIAL']
  ].map(([value, label]) => {
    const option = element('option', '', label);
    option.value = value;
    return option;
  }));

  function updateTypeInput() {
    const behind =
      $('archiveTypeInput').value === 'special';

    const label = $('archiveEpisodeLabel');
    const input = $('archiveEpisodeInput');

    label.hidden = behind;
    label.style.display = behind ? 'none' : '';
    input.required = !behind;
    input.disabled = behind;
    input.min = '0';
  }

  $('archiveTypeInput').addEventListener(
    'change', updateTypeInput
  );

  updateTypeInput();

  // Comment styles
  const style = document.createElement('style');

  style.textContent = `
    .archive-drive-expand { display:none; }
    @media (max-width:768px), (pointer:coarse) and (max-width:1024px) {
      .archive-video iframe.archive-drive-frame { display:block; width:100% !important; max-width:100% !important; min-width:0 !important; height:clamp(260px,65vw,420px) !important; aspect-ratio:auto !important; border:0; }
      .archive-video .archive-drive-expand { display:block; margin:8px 0 0 auto; padding:8px 12px; border:1px solid #b6c8ed; border-radius:6px; background:#e1eaff; color:#405c91; font-size:12px; }
      .archive-video iframe.archive-drive-frame:fullscreen { width:100% !important; height:100% !important; max-width:none !important; background:#000; }
    }
    .archive-drive-overlay { position:fixed; inset:0; z-index:2147483647; background:#111; display:flex; flex-direction:column; padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
    .archive-drive-overlay iframe { flex:1; width:100% !important; height:0 !important; min-height:0; max-width:none !important; border:0; }
    .archive-drive-overlay button { align-self:flex-end; margin:8px; padding:8px 14px; }
    .archive-drive-overlay { padding:0; overflow:hidden; }
    .archive-drive-stage { position:absolute; inset:0; display:flex; flex-direction:column; background:#111; box-sizing:border-box; padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
    .archive-drive-stage iframe { flex:1 1 0; min-height:0 !important; aspect-ratio:auto !important; }
    @media (orientation:portrait) {
      .archive-drive-stage { inset:auto; top:50%; left:50%; width:100vh; height:100vw; width:100dvh; height:100dvw; transform:translate(-50%,-50%) rotate(90deg); }
    }


    .archive-order-edit { margin: 0 0 12px; border:1px solid #c5cee7; border-radius:6px; background:#e5eafa; box-shadow:none; font-size:12px; }
    .archive-order-panel { padding:14px; background:#faf9ff; border:1px solid #c5cee7; border-radius:8px; font-size:12px; }
    .archive-order-list { display:grid; gap:8px; }
    .archive-order-row { display:flex; align-items:center; gap:8px; padding:10px; border:1px solid #c5cee7; border-radius:7px; background:white; }
    .archive-order-row.dragging { opacity:.45; }
    .archive-order-row.drop-target { border-color:#849ed7; background:#e5eafa; }
    .archive-order-grip,.archive-order-number { color:#939dc0; }
    .archive-order-title { flex:1; min-width:0; overflow-wrap:anywhere; }
    .archive-order-row button,.archive-order-actions button { border:1px solid #c5cee7; border-radius:5px; box-shadow:none; padding:5px 9px; }
    .archive-order-actions { display:flex; justify-content:flex-end; gap:8px; }
    .archive-order-actions button:last-child { background:#dce6fa; }
    .archive-subtabs { display:flex; gap:12px; margin:12px 0 18px; }
    .archive-subtabs button { flex:1; background:transparent; border:0; border-bottom:2px solid #e0e5f1; box-shadow:none; color:#8994ae; padding:10px 8px; font-size:13px; }
    .archive-subtabs button.active { border-bottom-color:#a4b8e7; color:#526b9e; font-weight:800; background:#f0f2fc; }
    .archive-subtabs button:hover { background:#f7eaf5; }
    .archive-comments {
      margin-top: 20px;
      padding: 14px;
      border: 1px solid #b8c9eb;
      border-radius: 8px;
      background: rgba(247,250,255,.94);
      color: #34456b;
    }

    .archive-comments-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 12px;
      font-size: 13px;
    }

    .archive-comments form {
      display: grid;
      gap: 8px;
      margin: 8px 0 14px;
    }

    .archive-comments input,
    .archive-comments textarea {
      box-sizing: border-box;
      width: 100%;
      padding: 9px;
      border: 1px solid #c4d2ed;
      border-radius: 5px;
      background: #fff;
      font: inherit;
      color: #34456b;
    }

    .archive-comments textarea {
      min-height: 70px;
      resize: vertical;
    }

    .archive-comment-fields {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .archive-comments .archive-comment-submit {
      justify-self: end;
      padding: 7px 13px;
      background: #e1eaff;
      border: 1px solid #b6c8ed;
      border-radius: 5px;
      color: #405c91;
      cursor: pointer;
      font-size: 12px;
    }

    .archive-comments .archive-comment-action {
      background: none;
      border: 0;
      box-shadow: none;
      color: #788ab0;
      font-size: 11px;
      padding: 3px 5px;
      cursor: pointer;
    }

    .archive-comments .archive-comment-item {
      padding: 12px 0;
      border-top: 1px solid #dce5f5;
    }

    .archive-comment-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 5px;
    }

    .archive-comment-date {
      font-size: 10px;
      color: #8b99b4;
    }

    .archive-comment-message {
      font-size: 13px;
      line-height: 1.6;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 9px 0;
      text-align: left;
    }

    .archive-comment-actions {
      display: flex;
      justify-content: flex-end;
      gap: 5px;
    }

    .archive-comment-replies {
      margin: 8px 0 0 15px;
      padding-left: 12px;
      border-left: 2px solid #cbd8f2;
    }

    .archive-comment-status {
      font-size: 11px;
      color: #7185ad;
      overflow-wrap: anywhere;
    }

    .archive-comment-empty {
      text-align: center;
      font-size: 12px;
      color: #8b99b4;
      padding: 14px 0;
    }

    .archive-comments [hidden] {
      display: none !important;
    }

    @media (max-width: 600px) {
      .archive-comment-fields {
        grid-template-columns: 1fr;
      }
    }
  `;

  document.head.append(style);

  // Video comments
  function mountComments(article, video) {
    if (!online || !db) return;

    const section = element(
      'section', 'archive-comments'
    );

    const head = element(
      'div', 'archive-comments-head'
    );

    const count = element(
      'strong', '', '♡ COMMENTS'
    );

    const list = element('div', 'archive-comment-list');

    const status = element(
      'p', 'archive-comment-status'
    );

    status.setAttribute('role', 'status');

    const refreshButton = button(
      '새로고침',
      'archive-comment-action',
      () => refreshComments()
    );

    head.append(count, refreshButton);
    section.append(head);

    function makeForm(parentId = null) {
      const form = element('form');

      const fields = element(
        'div', 'archive-comment-fields'
      );

      const nickname = element('input');

      nickname.placeholder = '닉네임';
      nickname.maxLength = 20;
      nickname.required = true;
      nickname.autocomplete = 'nickname';

      const password = element('input');

      password.type = 'password';
      password.placeholder = '삭제용 비밀번호 (4자 이상)';
      password.minLength = 4;
      password.maxLength = 72;
      password.required = true;
      password.autocomplete = 'new-password';

      fields.append(nickname, password);

      const message = element('textarea');

      message.placeholder = parentId
        ? '답글을 남겨주세요 ♡'
        : '댓글을 남겨주세요 ♡';

      message.maxLength = 300;
      message.required = true;
      message.rows = 3;

      const submit = element(
        'button',
        'archive-comment-submit',
        parentId ? '답글 등록' : '댓글 등록'
      );

      submit.type = 'submit';

      form.append(fields, message, submit);

      form.onsubmit = async e => {
        e.preventDefault();

        if (!nickname.value.trim() ||
            !message.value.trim()) {
          status.textContent =
            '닉네임과 내용을 입력해 주세요.';
          return;
        }

        if (
          password.value.length < 4 ||
          new TextEncoder().encode(password.value).length > 72
        ) {
          status.textContent =
            '삭제 비밀번호는 4자 이상, 72바이트 이하로 입력해 주세요.';
          return;
        }

        submit.disabled = true;
        status.textContent = '등록 중이에요...';

        try {
          const { error } = await db.rpc(
            'add_archive_comment',
            {
              p_video_id: video.id,
              p_nickname: nickname.value.trim(),
              p_message: message.value.trim(),
              p_password: password.value,
              p_parent_id: parentId
            }
          );

          if (error) {
            status.textContent =
              '등록 실패: ' + error.message;
            return;
          }

          form.reset();
          status.textContent = '등록되었어요 ♡';
          await refreshComments();

        } catch (error) {
          status.textContent =
            '등록 실패: ' + error.message;
        } finally {
          submit.disabled = false;
        }
      };

      return form;
    }

    section.append(makeForm(), status, list);
    article.append(section);

    function renderComment(comment, replies = []) {
      const item = element(
        'div', 'archive-comment-item'
      );

      const meta = element(
        'div', 'archive-comment-meta'
      );

      // Reuse the existing guestbook biscuit icon.
      const name = element(
        'span',
        'guestbook-entry-name guestbook-biscuit-name',
        comment.nickname
      );

      const date = element(
        'time',
        'archive-comment-date',
        new Date(comment.created_at).toLocaleString(
          'ko-KR',
          {
            timeZone: 'Asia/Seoul',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          }
        )
      );

      meta.append(name, date);

      const message = element(
        'p',
        'archive-comment-message',
        comment.message
      );

      const actions = element(
        'div', 'archive-comment-actions'
      );

      item.append(meta, message, actions);

      if (!comment.parent_id) {
        const replyForm = makeForm(comment.id);
        replyForm.hidden = true;

        const replyButton = button(
          '답글',
          'archive-comment-action',
          () => {
            replyForm.hidden = !replyForm.hidden;
          }
        );

        actions.append(replyButton);
        item.append(replyForm);
      }

      const deleteButton = button(
        '삭제',
        'archive-comment-action',
        async () => {
          const password = prompt(
            '삭제용 비밀번호를 입력해 주세요.'
          );

          if (password === null || !password) return;

          const warning = comment.parent_id
            ? '이 답글을 삭제할까요?'
            : '이 댓글과 작성된 답글을 삭제할까요?';

          if (!confirm(warning)) return;

          const { data, error } = await db.rpc(
            'delete_archive_comment',
            {
              p_comment_id: comment.id,
              p_password: password
            }
          );

          if (error || !data) {
            status.textContent = error
              ? '삭제 실패: ' + error.message
              : '비밀번호가 일치하지 않아요.';
            return;
          }

          status.textContent = '삭제되었어요.';
          await refreshComments();
        }
      );

      actions.append(deleteButton);

      if (authenticated) {
        actions.append(button(
          '관리자 삭제',
          'archive-comment-action',
          async () => {
            if (!confirm(
              '이 댓글과 연결된 답글을 삭제할까요?'
            )) return;

            const { data, error } = await db
              .from('archive_comments')
              .delete()
              .eq('id', comment.id)
              .select('id');

            if (error || !data?.length) {
              status.textContent =
                '삭제 실패: ' +
                (error?.message || '권한을 확인해 주세요.');
              return;
            }

            status.textContent = '삭제되었어요.';
            await refreshComments();
          }
        ));
      }

      if (replies.length) {
        const replyList = element(
          'div', 'archive-comment-replies'
        );

        for (const reply of replies) {
          replyList.append(renderComment(reply));
        }

        item.append(replyList);
      }

      return item;
    }

    let requestNumber = 0;

    async function refreshComments() {
      const request = ++requestNumber;
      refreshButton.disabled = true;

      try {
        const comments = [];
        const pageSize = 500;

        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await db
            .from('archive_comments')
            .select(
              'id,video_id,parent_id,nickname,message,created_at'
            )
            .eq('video_id', video.id)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1);

          if (error) throw error;

          comments.push(...(data || []));

          if (!data || data.length < pageSize) break;
        }

        if (request !== requestNumber) return;

        count.textContent =
          '♡ COMMENTS (' + comments.length + ')';

        list.replaceChildren();

        if (!comments.length) {
          list.append(element(
            'p',
            'archive-comment-empty',
            '아직 등록된 댓글이 없어요 ♡'
          ));
          return;
        }

        const repliesByParent = new Map();

        for (const comment of comments) {
          if (!comment.parent_id) continue;

          if (!repliesByParent.has(comment.parent_id)) {
            repliesByParent.set(comment.parent_id, []);
          }

          repliesByParent.get(comment.parent_id).push(comment);
        }

        for (const comment of comments) {
          if (comment.parent_id) continue;

          list.append(renderComment(
            comment,
            repliesByParent.get(comment.id) || []
          ));
        }

      } catch (error) {
        status.textContent =
          '댓글을 불러오지 못했어요. ' + error.message;
      } finally {
        if (request === requestNumber) {
          refreshButton.disabled = false;
        }
      }
    }

    refreshComments();
  }

  // Load archive videos
  async function refresh() {
    if (online) {
      const { data, error } = await db
        .from('archive_videos')
        .select(
          'id,program,episode,title,youtube_url,video_type,is_episode_behind,created_at,sort_order'
        )
        .order('created_at', { ascending: false });

      if (error) {
        msg(
          'archiveNotice',
          '영상 목록을 불러오지 못했어요. (' +
          error.message + ')'
        );
        return;
      }

      videos = data || [];

    } else {
      videos = loadLocal();
    }

    msg('archiveNotice', '');
    renderEpisodes();
  }

  // Episode and BEHIND buttons
  function renderEpisodes() {
    msg(
      'archiveProgramTitle',
      '💙 ' + names[program] + ' · EPISODES'
    );

    document.querySelectorAll('[data-program]')
      .forEach(b => {
        b.classList.toggle(
          'selected',
          b.dataset.program === program
        );
      });

    const root = $('archiveEpisodes');
    root.replaceChildren();

    const numbers = [
      ...new Set(
        videos
          .filter(v =>
            v.program === program && !isSpecial(v)
          )
          .map(v => Number(v.episode))
      )
    ].filter(n => Number.isInteger(n) && n >= 0)
     .sort((a, b) => a - b);

    if (
      episode !== 'special' &&
      !numbers.includes(episode)
    ) {
      episode = numbers.length
        ? numbers[0]
        : 'special';
      episodeTab = 'main';
    }

    for (const n of numbers) {
      root.append(button(
        'EP.' + String(n).padStart(2, '0'),
        'archive-episode' +
          (n === episode ? ' active' : ''),
        () => {
          episode = n;
          episodeTab = 'main';
          renderEpisodes();
        }
      ));
    }

    root.append(button(
      'SPECIAL',
      'archive-episode archive-behind' +
        (episode === 'special' ? ' active' : ''),
      () => {
        episode = 'special';
        renderEpisodes();
      }
    ));

    renderVideos();
  }

  function compareOrder(a, b) {
    return (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER)
      || String(b.created_at).localeCompare(String(a.created_at))
      || String(a.id).localeCompare(String(b.id));
  }

  function mountOrderEditor(root, matches) {
    const panel = element('section', 'archive-order-panel');
    const list = element('div', 'archive-order-list');
    const status = element('p', 'archive-comment-status');
    status.setAttribute('role', 'status');
    let draft = [...matches], dragged = null, busy = false;
    function move(from, to) {
      if (busy || from === to || to < 0 || to >= draft.length || from < 0) return;
      draft.splice(to, 0, draft.splice(from, 1)[0]);
      draw();
    }
    function draw() {
      list.replaceChildren();
      draft.forEach((v, i) => {
        const row = element('div', 'archive-order-row');
        row.draggable = !busy;
        row.append(element('span', 'archive-order-grip', '⠿'), element('span', 'archive-order-number', String(i+1).padStart(2,'0')), element('span', 'archive-order-title', v.title));
        const up = button('↑', '', () => move(i,i-1));
        const down = button('↓', '', () => move(i,i+1));
        up.disabled = busy || i === 0; down.disabled = busy || i === draft.length-1;
        up.setAttribute('aria-label','위로 이동'); down.setAttribute('aria-label','아래로 이동');
        row.append(up,down);
        row.ondragstart = e => { if(busy) {e.preventDefault();return;} dragged=v.id; e.dataTransfer.setData('text/plain',v.id); e.dataTransfer.effectAllowed='move'; row.classList.add('dragging'); };
        row.ondragover = e => { if(dragged !== null && !busy) {e.preventDefault(); e.dataTransfer.dropEffect='move'; row.classList.add('drop-target');} };
        row.ondragleave = () => row.classList.remove('drop-target');
        row.ondragend = () => {dragged=null; list.querySelectorAll('.drop-target,.dragging').forEach(x=>x.classList.remove('drop-target','dragging'));};
        row.ondrop = e => {e.preventDefault(); const from=draft.findIndex(x=>x.id===dragged); dragged=null; row.classList.remove('drop-target'); move(from,i);};
        list.append(row);
      });
    }
    const actions = element('div','archive-order-actions');
    const cancel = button('취소','',()=>renderVideos());
    const save = button('순서 저장','',async()=>{
      if(busy || !authenticated) return;
      busy=true; save.disabled=cancel.disabled=true; draw(); status.textContent='저장 중...';
      try {
        if(online) {
          const {error}=await db.rpc('save_archive_video_order',{p_ids:draft.map(v=>v.id)});
          if(error) throw error;
        }
        draft.forEach((v,i)=>{v.sort_order=i+1;});
        if(!online) saveLocal();
        if(panel.isConnected) renderVideos();
      } catch(error) {status.textContent='저장 실패: '+error.message;}
      finally {busy=false; save.disabled=cancel.disabled=false; draw();}
    });
    actions.append(cancel,save);
    panel.append(element('p','','영상을 드래그하여 순서를 변경해 주세요. 모바일에서는 화살표를 사용할 수 있어요.'),list,status,actions);
    root.append(panel); draw();
  }

  function renderVideos() {
    const root = $('archiveResults');
    root.replaceChildren();

    if (episode === null) return;
    const special = episode === 'special';
    const scoped = videos.filter(v => v.program === program &&
      (special ? isSpecial(v) : !isSpecial(v) && Number(v.episode) === episode));
    const behindCount = scoped.filter(isBehind).length;
    const matches = special ? scoped : scoped.filter(v =>
      episodeTab === 'behind' ? isBehind(v) : !isBehind(v));

    matches.sort(compareOrder);

    root.append(element('h3', '', names[program] + ' · ' +
      (special ? 'SPECIAL' : episode + '화')));

    if (!special) {
      const tabs = element('div', 'archive-subtabs');
      for (const [key, label] of [['main', '본편'], ['behind', 'BEHIND (' + behindCount + ')']]) {
        const tab = button(label, episodeTab === key ? 'active' : '', () => {
          episodeTab = key;
          renderVideos();
        });
        tab.setAttribute('aria-pressed', String(episodeTab === key));
        tabs.append(tab);
      }
      root.append(tabs);
    }

    if (!matches.length) {
      root.append(element('p', 'archive-placeholder',
        special ? '아직 등록된 SPECIAL 영상이 없어요 ♡' :
        episodeTab === 'behind' ? '아직 등록된 비하인드 영상이 없어요 ♡' :
        '아직 등록된 본편 영상이 없어요 ♡'));
      return;
    }

    if (authenticated && matches.length > 1) {
      const edit = button('영상 순서 편집', 'archive-order-edit', () => {
        edit.remove();
        root.querySelectorAll('.archive-video').forEach(el => el.hidden = true);
        mountOrderEditor(root, matches);
      });
      root.append(edit);
    }

    for (const v of matches) {
      const article = element(
        'article', 'archive-video'
      );

      article.append(element('h3', '', v.title));

      const driveSrc = drivePreview(v.youtube_url);
      const src = driveSrc || youtubePreview(v.youtube_url);

      if (src) {
        const frame = document.createElement('iframe');

        frame.src = src;
        frame.title = v.title;
        frame.loading = 'lazy';
        frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
        frame.allowFullscreen = true;
        frame.referrerPolicy =
          'strict-origin-when-cross-origin';

        article.append(frame);
        if (driveSrc) {
          frame.classList.add('archive-drive-frame');
          article.append(button('⛶ 전체 화면 재생', 'archive-drive-expand', async () => {
            const overlay = element('div', 'archive-drive-overlay');
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-label', '가로 화면 영상 재생');
            const stage = element('div', 'archive-drive-stage');
            const oldOverflow = document.body.style.overflow;
            const expanded = frame.cloneNode(false);
            expanded.removeAttribute('loading');
            let closed = false, locked = false, entered = false;
            const unlock = () => {
              if (locked) { try { screen.orientation.unlock(); } catch (_) {} locked = false; }
            };
            const close = () => {
              if (closed) return;
              closed = true;
              unlock();
              document.removeEventListener('fullscreenchange', onFullscreen);
              document.removeEventListener('keydown', onKey);
              if (document.fullscreenElement === overlay) {
                document.exitFullscreen().catch(() => {});
              }
              overlay.remove();
              document.body.style.overflow = oldOverflow;
              frame.src = driveSrc;
            };
            const onKey = e => { if (e.key === 'Escape') close(); };
            const onFullscreen = () => {
              if (document.fullscreenElement === overlay) entered = true;
              else if (entered) close();
            };
            frame.src = 'about:blank';
            stage.append(button('닫기 ×', '', close), expanded);
            overlay.append(stage);
            document.body.append(overlay);
            document.body.style.overflow = 'hidden';
            document.addEventListener('keydown', onKey);
            document.addEventListener('fullscreenchange', onFullscreen);
            try {
              if (overlay.requestFullscreen) {
                await overlay.requestFullscreen();
                if (closed) return;
                entered = document.fullscreenElement === overlay;
                if (entered && screen.orientation?.lock) {
                  await screen.orientation.lock('landscape');
                  locked = true;
                  if (closed) unlock();
                }
              }
            } catch (_) { /* CSS rotates the stage when the viewport stays portrait. */ }
          }));
        }

      } else {
        article.append(element(
          'p', '', '영상 링크를 확인해 주세요.'
        ));
      }

      if (authenticated) {
        article.append(button(
          '영상 삭제',
          'delete',
          async () => {
            if (!confirm(
              '이 영상과 해당 댓글을 모두 삭제할까요?'
            )) return;

            if (online) {
              const { data, error } = await db
                .from('archive_videos')
                .delete()
                .eq('id', v.id)
                .select('id');

              if (error || !data?.length) {
                alert(
                  '삭제 실패: ' +
                  (error?.message || '권한을 확인해 주세요.')
                );
                return;
              }

            } else {
              videos = videos.filter(x => x.id !== v.id);
              saveLocal();
            }

            await refresh();
          }
        ));
      }

      mountComments(article, v);
      root.append(article);
    }
  }

  function showTab(which) {
    const live = which === 'live';

    $('liveArchiveView').hidden = !live;
    $('archiveVideoView').hidden = live;

    if ($('guestbookView')) {
      $('guestbookView').hidden = true;
    }

    $('archiveLiveTab').classList.toggle('active', live);
    $('archiveVideoTab').classList.toggle('active', !live);

    $('archiveLiveTab').setAttribute(
      'aria-pressed', String(live)
    );

    $('archiveVideoTab').setAttribute(
      'aria-pressed', String(!live)
    );

    if (!live) refresh();
  }

  $('archiveLiveTab').onclick =
    () => showTab('live');

  $('archiveVideoTab').onclick =
    () => showTab('video');

  document.querySelectorAll('[data-program]')
    .forEach(b => {
      b.onclick = () => {
        program = b.dataset.program;
        episode = null;
        episodeTab = 'main';
        renderEpisodes();
      };
    });

  async function updateAuth() {
    if (online) {
      const { data } = await db.auth.getSession();

      authenticated =
        data?.session?.user?.email ===
        'naleun830@gmail.com';

    } else {
      authenticated = true;
    }

    renderVideos();
  }

  // Admin registration
  $('archiveForm').onsubmit = async e => {
    e.preventDefault();

    await updateAuth();

    if (!authenticated) {
      msg(
        'archiveAdminStatus',
        '먼저 관리자 로그인을 해 주세요.'
      );
      return;
    }

    const p = $('archiveProgramInput').value;
    const type = $('archiveTypeInput').value;
    const raw = $('archiveEpisodeInput').value;

    const n = type === 'special'
      ? 0
      : Number(raw);

    const title =
      $('archiveTitleInput').value.trim();

    const url =
      $('archiveUrlInput').value.trim();

    if (
      !names[p] ||
      !['episode', 'behind', 'special'].includes(type) ||
      (type !== 'special' && raw.trim() === '') ||
      !Number.isInteger(n) ||
      n < 0 ||
      n > 999 ||
      !title ||
      !(drivePreview(url) || youtubePreview(url))
    ) {
      msg(
        'archiveAdminStatus',
        '프로그램, 영상 종류, 회차, 제목, 구글 드라이브 또는 유튜브 링크를 확인해 주세요.'
      );
      return;
    }

    const record = {
      program: p,
      episode: n,
      title: title,
      youtube_url: url,
      video_type: type === 'special' ? 'behind' : type,
      is_episode_behind: type === 'behind'
    };

    const submit =
      $('archiveForm').querySelector('[type="submit"]');

    if (submit) submit.disabled = true;

    try {
      if (online) {
        const { error } = await db
          .from('archive_videos')
          .insert(record);

        if (error) {
          msg(
            'archiveAdminStatus',
            '등록 실패: ' + error.message
          );
          return;
        }

      } else {
        videos.unshift({
          id: crypto.randomUUID(),
          ...record,
          sort_order: Math.max(0, ...videos.map(v => v.sort_order || 0)) + 1,
          created_at: new Date().toISOString()
        });

        saveLocal();
      }

      $('archiveTitleInput').value = '';
      $('archiveUrlInput').value = '';

      program = p;
      episode = type === 'special' ? 'special' : n;
      episodeTab = type === 'behind' ? 'behind' : 'main';

      msg(
        'archiveAdminStatus',
        type === 'special'
          ? '♡ SPECIAL 영상이 등록되었어요!'
          : type === 'behind'
          ? '♡ ' + n + '화 비하인드 영상이 등록되었어요!'
          : '♡ ' + n + '화 영상이 등록되었어요!'
      );

      await refresh();

    } finally {
      if (submit) submit.disabled = false;
    }
  };

  if (online) {
    db.auth.onAuthStateChange(() => {
      setTimeout(updateAuth, 0);
    });
  }

  $('adminToggle').addEventListener('click', () => {
    setTimeout(updateAuth, 100);
  });

  $('logout').addEventListener('click', () => {
    setTimeout(updateAuth, 100);
  });

  updateAuth();
  refresh();
})();
