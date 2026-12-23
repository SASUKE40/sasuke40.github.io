(() => {
    const NS = 'http://www.w3.org/2000/svg';
    const zh = document.documentElement.lang.startsWith('zh');
    const t = (en, cn) => zh ? cn : en;
    const none = (text) => text === 'None' || text === '无';
    const make = (node, attrs, kids) => {
        for (const [k, v] of Object.entries(attrs || {})) {
            if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
            else if (v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
        }
        node.append(...[kids ?? []].flat());
        return node;
    };
    const h = (tag, attrs, kids) => make(document.createElement(tag), attrs, kids);
    const s = (tag, attrs, kids) => make(document.createElementNS(NS, tag), attrs, kids);
    const num = (t) => parseFloat(t.replace(/[^0-9.\-]/g, ''));
    const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : Math.round(n).toLocaleString('en-US');
    const signed = (n) => (n < 0 ? '−' : '+') + Math.abs(n).toFixed(1);

    // The Markdown table in each figure is the only copy of its data.
    const rows = (root) => [...root.querySelectorAll('.viz-data tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.trim()));

    const legend = (items, dot) => h('div', { class: 'viz-legend' }, items.map(([color, name]) =>
        h('span', {}, [h('i', { class: dot && 'dot', style: `background:var(${color})` }), name])));

    const tooltip = (root) => {
        const tip = h('div', { class: 'viz-tip', hidden: true });
        root.append(tip);
        return {
            show(target, title, lines) {
                tip.replaceChildren(h('b', {}, title), ...lines.map((l) => h('span', {}, l)));
                tip.hidden = false;
                const a = root.getBoundingClientRect(), b = target.getBoundingClientRect();
                const x = b.left + b.width / 2 - a.left - tip.offsetWidth / 2;
                const y = b.top - a.top - tip.offsetHeight - 8;
                tip.style.left = Math.max(6, Math.min(x, a.width - tip.offsetWidth - 6)) + 'px';
                tip.style.top = (y < 4 ? b.bottom - a.top + 8 : y) + 'px';
            },
            hide() { tip.hidden = true; },
        };
    };
    const hover = (node, tip, title, lines) => {
        make(node, { class: 'hit', tabindex: 0, role: 'img', 'aria-label': [title, ...lines].join(t('. ', '。')) });
        const on = () => tip.show(node, title, lines);
        for (const e of ['pointerenter', 'focus', 'click']) node.addEventListener(e, on);
        for (const e of ['pointerleave', 'blur']) node.addEventListener(e, tip.hide);
        return node;
    };
    // Bar with a square baseline end and a rounded data end.
    const bar = (x0, x1, y, t, color) => {
        const d = x1 < x0 ? -1 : 1, r = Math.min(4, Math.abs(x1 - x0));
        return s('path', { fill: `var(${color})`, d: `M${x0} ${y}H${x1 - d * r}Q${x1} ${y} ${x1} ${y + r}V${y + t - r}Q${x1} ${y + t} ${x1 - d * r} ${y + t}H${x0}Z` });
    };
    const responsive = (body, draw) => {
        let last = 0;
        new ResizeObserver(() => { const w = Math.floor(body.clientWidth); if (w && w !== last) draw(last = w); }).observe(body);
    };

    const charts = {
        // One real run, one step at a time.
        loop(root, body) {
            const data = rows(root);
            let i = 0;
            const box = (name, sub) => h('div', { class: 'loop-box' }, [name, h('small', {}, sub)]);
            const ctx = box(t('Context', '上下文'), t('what the model reads', '模型读取的内容')), model = box(t('Model', '模型'), t('chooses the next action', '决定下一步')), tool = box(t('Tool', '工具'), t('runs the action', '执行动作'));
            const arrow = () => h('span', { 'aria-hidden': 'true' }, '→');
            const track = h('div', { class: 'loop-ctx', 'aria-hidden': 'true' });
            const text = h('div', { class: 'cmd', 'aria-live': 'polite' });
            const back = h('button', { type: 'button', onclick: () => go(i - 1) }, t('Back', '上一步'));
            const next = h('button', { type: 'button', onclick: () => go(i === data.length - 1 ? 0 : i + 1) });
            const max = num(data.at(-1)[2]);
            const go = (n) => {
                i = n;
                const [, what, tokens, cmd] = data[i], final = i === data.length - 1;
                ctx.classList.add('on'); model.classList.add('on'); tool.classList.toggle('on', !final);
                track.replaceChildren(...data.slice(0, i + 1).map((r, k) =>
                    h('i', { style: `width:${(num(r[2]) - (k ? num(data[k - 1][2]) : 0)) / max * 100}%` })));
                text.replaceChildren(h('p', {}, [h('b', {}, t(`Step ${i + 1} of ${data.length}. ${what}`, `第 ${i + 1} 步，共 ${data.length} 步：${what}`))]),
                    h('p', {}, t(`The model reads ${tokens} tokens${final ? ', then replies and the run ends.' : ', then calls the tool:'}`,
                        `模型读取 ${tokens} 个 Token，${final ? '然后回复，运行结束。' : '然后调用工具：'}`)),
                    ...(final ? [] : [h('code', {}, cmd)]));
                back.disabled = i === 0;
                next.textContent = final ? t('Start again', '重新开始') : t('Next step', '下一步');
            };
            body.append(h('div', { class: 'loop-flow' }, [ctx, arrow(), model, arrow(), tool]), h('div', { class: 'loop-back', 'aria-hidden': 'true' }),
                h('p', { class: 'loop-cap' }, t('The tool output goes back into the context', '工具的输出会回到上下文里')),
                legend([['--v-1', t('Context from earlier steps', '之前步骤的上下文')], ['--v-2', t('Added since the last step', '上一步之后新增')]]), track, text,
                h('div', { class: 'viz-row', style: 'margin:10px 0 0' }, [back, next]));
            go(0);
        },

        // Arithmetic for an append-only context with a perfect cache.
        simulator(root, body) {
            const state = { n: 30, first: 2000, add: 1000 };
            const calc = (n) => {
                const total = n * state.first + state.add * n * (n - 1) / 2, fresh = state.first + (n - 1) * state.add;
                return { total, fresh, cached: total - fresh };
            };
            const svg = s('svg', { role: 'img' });
            const stat = (name) => { const b = h('b'); return [b, h('div', {}, [h('span', {}, name), b])]; };
            const [total, a] = stat(t('Input tokens sent', '发送的输入 Token')), [rate, b] = stat(t('Cache hit rate', '缓存命中率')), [save, c] = stat(t('Saved by 5 fewer steps', '少走 5 步可节省'));
            const slider = (key, name, min, max, step) => {
                const out = h('output', {}, state[key].toLocaleString('en-US'));
                return h('label', {}, [name, out, h('input', { type: 'range', min, max, step, value: state[key], oninput: (e) => {
                    state[key] = +e.target.value; out.textContent = state[key].toLocaleString('en-US'); draw();
                } })]);
            };
            let width = 0;
            const draw = () => {
                const { n, first, add } = state, r = calc(n), H = 150, top = first + add * (n - 1), band = width / n, gap = band > 6 ? 2 : 1;
                svg.setAttribute('viewBox', `0 0 ${width} ${H + 22}`);
                svg.setAttribute('aria-label', t(`${n} steps send ${fmt(r.total)} input tokens in total`, `${n} 步总共发送 ${fmt(r.total)} 个输入 Token`));
                svg.replaceChildren(...Array.from({ length: n }, (_, k) => {
                    const all = first + add * k, fresh = k ? add : first, x = k * band, w = Math.min(24, band - gap);
                    const hf = fresh / top * H, hc = (all - fresh) / top * H;
                    return s('g', {}, [hc > 0 && s('rect', { x, y: H - hc, width: w, height: hc, fill: 'var(--v-1)' }),
                        s('rect', { x, y: H - hc - hf, width: w, height: Math.max(1, hf - (hc > 0 && hf > 4 ? 2 : 0)), rx: Math.min(2, w / 3), fill: 'var(--v-2)' })].filter(Boolean));
                }), s('line', { x1: 0, x2: width, y1: H + .5, y2: H + .5, stroke: 'var(--v-axis)' }),
                s('text', { x: 0, y: H + 17 }, t('Step 1', '第 1 步')), s('text', { x: width, y: H + 17, 'text-anchor': 'end' }, t(`Step ${n}`, `第 ${n} 步`)));
                total.textContent = fmt(r.total);
                rate.textContent = Math.round(r.cached / r.total * 100) + '%';
                save.textContent = Math.round((1 - calc(n - 5).total / r.total) * 100) + '%';
            };
            body.append(slider('n', t('Steps in the run', '运行的步骤数'), 6, 75, 1), slider('add', t('New tokens per step', '每步新增的 Token'), 100, 4000, 100), slider('first', t('Tokens in the first request', '首次请求的 Token'), 500, 22000, 500),
                h('div', { class: 'viz-stats' }, [a, b, c]), legend([['--v-1', t('Read from the cache', '从缓存读取')], ['--v-2', t('New input', '新输入')]]), svg);
            responsive(body, (w) => { width = w; draw(); });
        },

        polling(root, body) {
            const tip = tooltip(root), data = rows(root), holder = h('div');
            body.append(legend([['--v-2', t('Polling calls', '轮询调用')], ['--v-1', t('Other calls', '其他调用')]]), holder);
            responsive(body, (w) => {
                const max = num(data[0][1]), W = w - 40, svg = s('svg', { viewBox: `0 0 ${w} 104` });
                data.forEach(([name, calls, poll, cost], i) => {
                    const y = i * 52, all = num(calls), p = num(poll) || 0, x = p / max * W;
                    const g = s('g', {}, [s('text', { x: 0, y: y + 14, class: 'strong' }, name)]);
                    if (p) g.append(s('rect', { x: 0, y: y + 21, width: x - 2, height: 18, fill: 'var(--v-2)' }));
                    g.append(bar(x, all / max * W, y + 21, 18, '--v-1'), s('text', { x: all / max * W + 6, y: y + 35, class: 'strong' }, calls),
                        s('rect', { x: 0, y, width: w, height: 46, fill: 'transparent' }));
                    svg.append(hover(g, tip, t(`${calls} calls, ${cost}`, `${calls} 次调用，${cost}`), [name, p ? t(`${poll} polling calls`, `${poll} 次轮询`) : t('Polling not reported', '未公布轮询次数')]));
                });
                holder.replaceChildren(svg);
            });
        },

        // 22 harnesses. Choose the factor on the x-axis.
        factors(root, body) {
            const tip = tooltip(root), data = rows(root).map((r) => ({ name: r[0], raw: r, v: r.map(num) }));
            const F = [
                { col: 4, name: t('Steps', '步骤数'), r: '+0.51', axis: t('Steps per pass', '每次通过的步骤数'), lo: 20, hi: 80, tick: 20, f: (v) => v, say: t('More steps often cost more.', '步骤越多，往往越贵。') },
                { col: 3, name: t('Cache hit rate', '缓存命中率'), r: '−0.03', axis: t('Cache hit rate', '缓存命中率'), lo: 86, hi: 96, tick: 2, f: (v) => v + '%', say: t('No clear link with cost.', '与成本没有明显关系。') },
                { col: 1, name: t('First request', '首次请求'), r: '+0.01', axis: t('Tokens in the first request', '首次请求的 Token'), lo: 0, hi: 24000, tick: 8000, f: (v) => v.toLocaleString('en-US'), say: t('No clear link with cost.', '与成本没有明显关系。') },
                { col: 2, name: t('Tools', '工具数'), r: '+0.02', axis: t('Tools offered', '提供的工具数'), lo: 0, hi: 30, tick: 10, f: (v) => v, say: t('No clear link with cost.', '与成本没有明显关系。') },
            ];
            let cur = F[0], picked = '', width = 0;
            const svg = s('svg'), r = h('b'), say = h('b', { style: 'font-size:15px' });
            const buttons = F.map((f) => h('button', { type: 'button', onclick: () => { cur = f; draw(); } }, f.name));
            const select = h('select', { 'aria-label': t('Highlight a harness', '高亮一个 Harness'), onchange: (e) => { picked = e.target.value; draw(); } },
                [h('option', { value: '' }, t('Highlight a harness', '高亮一个 Harness')), ...data.map((d) => d.name).sort().map((n) => h('option', { value: n }, n))]);
            const lines = (d) => zh
                ? [`每次通过 ${d.raw[5]}`, `${d.raw[4]} 步，缓存命中率 ${d.raw[3]}`, `首次请求 ${d.raw[1]} 个 Token，${d.raw[2]} 个工具`]
                : [`${d.raw[5]} per pass`, `${d.raw[4]} steps, ${d.raw[3]} cache hit rate`, `${d.raw[1]} first-request tokens, ${d.raw[2]} tools`];
            const draw = () => {
                const L = 44, T = 10, H = 250, W = width - L - 14, y = (v) => T + H - (v - .8) / 1 * H, x = (v) => L + (v - cur.lo) / (cur.hi - cur.lo) * W;
                buttons.forEach((b, i) => b.setAttribute('aria-pressed', F[i] === cur));
                r.textContent = cur.r; say.textContent = cur.say;
                svg.setAttribute('viewBox', `0 0 ${width} ${H + 56}`);
                svg.replaceChildren();
                for (const v of [.8, 1, 1.2, 1.4, 1.6, 1.8]) svg.append(s('line', { x1: L, x2: width - 14, y1: y(v), y2: y(v), stroke: v === .8 ? 'var(--v-axis)' : 'var(--v-grid)' }), s('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, '$' + v.toFixed(2)));
                for (let v = cur.lo; v <= cur.hi; v += cur.tick) svg.append(s('text', { x: x(v), y: T + H + 20, 'text-anchor': 'middle' }, cur.f(v)));
                svg.append(s('text', { x: L + W / 2, y: T + H + 42, 'text-anchor': 'middle' }, cur.axis));
                const pts = data.map((d) => ({ d, px: x(d.v[cur.col]), py: y(d.v[5]) }));
                const ring = s('circle', { r: 8, fill: 'none', stroke: 'var(--v-ink)', 'stroke-width': 1.5, visibility: 'hidden' });
                for (const p of pts) if (p.d.name !== picked) svg.append(s('circle', { cx: p.px, cy: p.py, r: 5, fill: 'var(--v-1)', stroke: 'var(--v-surface)', 'stroke-width': 2, opacity: picked ? .4 : 1 }));
                const sorted = [...pts].sort((a, b) => a.d.v[5] - b.d.v[5]);
                const labels = picked ? pts.filter((p) => p.d.name === picked) : [sorted[0], sorted.at(-1)];
                for (const p of labels) {
                    if (picked) svg.append(s('circle', { cx: p.px, cy: p.py, r: 7, fill: 'var(--v-2)', stroke: 'var(--v-surface)', 'stroke-width': 2 }));
                    const end = p.px > L + W * .55;
                    svg.append(s('text', { x: p.px + (end ? -11 : 11), y: p.py + 4, 'text-anchor': end ? 'end' : 'start', class: 'strong', stroke: 'var(--v-surface)', 'stroke-width': 4, 'paint-order': 'stroke' }, `${p.d.name} ${p.d.raw[5]}`));
                }
                svg.append(ring);
                // The nearest dot answers, so the pointer never has to land on one.
                const near = (e) => {
                    const m = svg.getBoundingClientRect(), k = width / m.width, mx = (e.clientX - m.left) * k, my = (e.clientY - m.top) * k;
                    const p = pts.reduce((a, b) => Math.hypot(a.px - mx, a.py - my) <= Math.hypot(b.px - mx, b.py - my) ? a : b);
                    make(ring, { cx: p.px, cy: p.py, visibility: 'visible' });
                    tip.show(ring, p.d.name, lines(p.d));
                };
                svg.append(s('rect', { x: L, y: 0, width: W + 14, height: H + T, fill: 'transparent', onpointermove: near, onpointerdown: near, onpointerleave: () => { ring.setAttribute('visibility', 'hidden'); tip.hide(); } }));
                const d = data.find((q) => q.name === picked);
                pickedText.textContent = d ? `${d.name}${t(': ', '：')}${lines(d).join(t('. ', '。'))}${t('.', '。')}` : t('Each dot is one harness. Lower is cheaper.', '每个点代表一个 Harness，越低越便宜。');
            };
            const pickedText = h('p', { 'aria-live': 'polite', style: 'font-size:13px;color:var(--v-ink2)' });
            body.append(h('div', { class: 'viz-row', role: 'group', 'aria-label': t('Factor', '因素') }, buttons), h('div', { class: 'viz-row' }, select),
                h('div', { class: 'viz-stats' }, [h('div', {}, [h('span', {}, t('Rank correlation with cost', '与成本的秩相关')), r]), h('div', {}, [h('span', {}, t('What it suggests', '说明什么')), say])]), svg, pickedText);
            svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', t('Scatter plot of cost per pass against the chosen factor. The data table has every value.', '每次通过的成本与所选因素的散点图。所有数值都在数据表里。'));
            responsive(body, (w) => { width = w; draw(); });
        },

        // FreeHand minus the first-party harness.
        lead(root, body) {
            const tip = tooltip(root), data = rows(root), holder = h('div');
            body.append(legend([['--v-1', t('FreeHand scores higher', 'FreeHand 得分更高')], ['--v-2', t('First-party harness scores higher', '官方 Harness 得分更高')]]), holder);
            responsive(body, (w) => {
                const mid = w / 2, k = (w / 2 - 44) / 8, svg = s('svg', { viewBox: `0 0 ${w} ${data.length * 46 + 4}` });
                svg.append(s('line', { x1: mid, x2: mid, y1: 0, y2: data.length * 46, stroke: 'var(--v-axis)' }));
                data.forEach(([model, other, theirs, ours], i) => {
                    const y = i * 46, d = Math.round((num(ours) - num(theirs)) * 10) / 10, x = mid + d * k;
                    svg.append(hover(s('g', {}, [s('text', { x: d < 0 ? mid + 8 : mid - 8, y: y + 28, 'text-anchor': d < 0 ? 'start' : 'end' }, model), bar(mid, x, y + 15, 18, d < 0 ? '--v-2' : '--v-1'),
                        s('text', { x: x + (d < 0 ? -6 : 6), y: y + 28, class: 'strong', 'text-anchor': d < 0 ? 'end' : 'start' }, signed(d)),
                        s('rect', { x: 0, y, width: w, height: 46, fill: 'transparent' })]), tip, t(`${signed(d)} points`, `${signed(d)} 分`), [model, `FreeHand ${ours}%`, `${other} ${theirs}%`]));
                });
                holder.replaceChildren(svg);
            });
        },

        cycle(root, body) {
            // Each entry links to the article heading that starts with its number.
            const steps = zh ? [
                ['任务', '准备任务和评分器', '你会得到信得过的通过或失败结果。'],
                ['运行', '用其他 Harness 跑同一个任务', '你会得到每个 Harness 在同一模型上的一条轨迹。'],
                ['对比', '把步骤并排对比', '你会得到一份只有你的 Harness 才需要的步骤清单。'],
                ['修改', '把这一步搬进自己的代码', '你会得到一个小改动，去掉一个多余的步骤。'],
                ['测试', '在其他任务上测试改动', '保留或放弃这个改动，然后重新开始。'],
            ] : [
                ['Task', 'Build a task and a grader', 'You get a pass or a fail that you can trust.'],
                ['Run', 'Run other harnesses on the same task', 'You get one trajectory for each harness, all on the same model.'],
                ['Compare', 'Compare the steps side by side', 'You get a list of the steps that only your harness needed.'],
                ['Change', 'Bring the step into your own code', 'You get one small change that removes one extra step.'],
                ['Test', 'Test the change on other tasks', 'You keep the change or drop it. Then you start again.'],
            ];
            const headings = [...document.querySelectorAll('.article-content h3[id]')];
            const link = (i) => '#' + headings.find((x) => x.textContent.trim().startsWith(`${i + 1}. `)).id;
            const text = h('div', { 'aria-live': 'polite', style: 'margin-top:12px;min-height:64px' });
            const go = (i) => {
                buttons.forEach((b, k) => b.setAttribute('aria-pressed', k === i));
                const [, title, gain] = steps[i];
                text.replaceChildren(h('p', {}, h('b', {}, title)), h('p', {}, [gain + ' ', h('a', { href: link(i) }, t('Read this part', '阅读这一节'))]));
            };
            const buttons = steps.map(([name], i) => h('button', { type: 'button', onclick: () => go(i) }, [h('b', {}, String(i + 1)), name]));
            body.append(h('div', { class: 'cycle' }, buttons), h('div', { class: 'cycle-back', 'aria-hidden': 'true' }), text);
            go(0);
        },

        // The same task, lined up. Select a row to see the commands.
        trace(root, body) {
            const data = rows(root);
            const cell = (step, what) => h('span', {}, none(step) ? h('span', { class: 'none' }, t('No such step', '没有这一步')) : [h('b', {}, String(num(step))), what]);
            const side = (step, cmd, tokens) => h('div', {}, none(step) ? '' : [h('code', {}, cmd), h('small', {}, t(`${tokens} input tokens`, `${tokens} 个输入 Token`))]);
            body.append(h('div', { class: 'trace-head' }, [h('span', {}, ['Cody', h('small', {}, t('7 steps, $0.056', '7 步，$0.056'))]), h('span', {}, ['Claude Code', h('small', {}, t('6 steps, $0.090', '6 步，$0.090'))])]));
            data.forEach(([what, a, ca, ta, b, cb, tb], i) => {
                const detail = h('div', { class: 'trace-detail trace-pair', hidden: i > 0 }, [side(a, ca, ta), side(b, cb, tb)]);
                const row = h('button', { type: 'button', class: 'trace-row' + (none(b) ? ' extra' : ''), 'aria-expanded': i === 0, onclick: () => {
                    detail.hidden = !detail.hidden; row.setAttribute('aria-expanded', !detail.hidden);
                } }, h('span', { class: 'trace-pair' }, [cell(a, what), cell(b, what)]));
                body.append(row, detail);
            });
        },

    };

    const init = () => document.querySelectorAll('.viz[data-viz]').forEach((root) => {
        const draw = charts[root.dataset.viz];
        if (!draw) return;
        draw(root, root.querySelector('.viz-body'));
        root.querySelector('.viz-data')?.removeAttribute('open');
    });
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
