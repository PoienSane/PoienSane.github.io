'use strict';
/** 本地监视服务：实时事件(SSE) + 静态资源 + 题库浏览 API */
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, decodeURIComponent(rel)));
  return p.startsWith(base) ? p : null;
}

function sendFile(res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

function json(res, obj, code = 200) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function createServer({ port, root, out, clients, getInit, getQuestions, meta, control }) {
  const katexDist = path.join(root, 'node_modules', 'katex', 'dist');
  const publicDir = path.join(root, 'public');

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const p = u.pathname;

    if (p === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`event: init\ndata: ${JSON.stringify({ ...getInit(), meta })}\n\n`);
      clients.add(res);
      const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch { /* ignore */ } }, 15000);
      req.on('close', () => { clients.delete(res); clearInterval(hb); });
      return;
    }
    if (p === '/api/control' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        let action = '';
        try { action = JSON.parse(body).action; } catch { /* ignore */ }
        json(res, control(action));
      });
      return;
    }
    if (p === '/api/questions') {
      const all = getQuestions();
      const type = u.searchParams.get('type') || '';
      const topic = u.searchParams.get('topic') || '';
      const tier = u.searchParams.get('tier') || '';
      const kw = (u.searchParams.get('q') || '').trim();
      const img = u.searchParams.get('img') || '';
      const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10));
      const size = Math.min(50, Math.max(1, parseInt(u.searchParams.get('size') || '10', 10)));
      let list = all;
      if (type) list = list.filter((q) => q.type === type);
      if (topic) list = list.filter((q) => q.topic === topic);
      if (tier) list = list.filter((q) => q.tier === tier);
      if (img === '1') list = list.filter((q) => q.hasImage);
      if (kw) list = list.filter((q) => (q.stemText + q.answerText + q.source).includes(kw));
      const total = list.length;
      const items = list.slice().reverse().slice((page - 1) * size, page * size).map((q) => ({
        id: q.id, type: q.type, topic: q.topic, tier: q.tier, tierDesc: q.tierDesc, source: q.source, year: q.year,
        stem: q.stem, options: q.options, answer: q.answer, analysis: q.analysis, images: q.images.length, url: q.url,
      }));
      return json(res, { total, page, size, items });
    }
    if (p.startsWith('/vendor/katex/')) {
      const f = safeJoin(katexDist, p.slice('/vendor/katex/'.length));
      if (!f) { res.writeHead(403); return res.end(); }
      return sendFile(res, f);
    }
    if (p.startsWith('/files/')) {
      const f = safeJoin(out, p.slice('/files/'.length));
      if (!f) { res.writeHead(403); return res.end(); }
      return sendFile(res, f);
    }
    if (p === '/' || p === '/index.html') return sendFile(res, path.join(publicDir, 'index.html'));
    res.writeHead(404);
    res.end('Not found');
  });

  return new Promise((resolve, reject) => {
    let tries = 0;
    const listen = (pt) => {
      server.once('error', (e) => {
        if (e.code === 'EADDRINUSE' && tries++ < 20) listen(pt + 1);
        else reject(e);
      });
      server.listen(pt, '127.0.0.1', () => resolve({ port: pt, close: () => server.close() }));
    };
    listen(port);
  });
}

module.exports = { createServer };
