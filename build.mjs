#!/usr/bin/env node
// Rebuilds dist/ from the latest upstream Tube Cleaner plus the local patches.
//
//   node build.mjs                 fetch upstream from GitHub
//   node build.mjs path/to/file.js use a local copy of upstream instead
//
// Every patch must match exactly once; if upstream changes the code a patch
// anchors on, the build fails instead of shipping a half-patched script.

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const UPSTREAM = 'https://raw.githubusercontent.com/0xCUB3/wBlock-userscripts/main/packages/tube-cleaner/dist/tube-cleaner.user.js';
const NAME = "Juan's Tube Cleaner";
// Bump when the patches change without an upstream release, so installed
// copies still see a newer @version and update.
const PATCH_REVISION = 1;

const repo = process.env.GITHUB_REPOSITORY || process.env.REPO;
if (!repo) throw new Error('Set REPO=owner/name (GITHUB_REPOSITORY is set automatically in Actions)');
const RAW = `https://raw.githubusercontent.com/${repo}/main/dist`;

const PATCHES = [
  {
    name: 'speed hotkeys: helpers',
    find: `    function onPlayerHotkey(event) {
`,
    replace: `    // YouTube's own < / > speed hotkeys write video.playbackRate from page
    // script, which the playback property lock drops. Handle them here and
    // write through the native setter instead, using YouTube's speed steps.
    var SPEED_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

    function stepPlaybackRate(video, direction) {
        var rate = Number(video.playbackRate) || 1;
        var next = rate;
        if (direction > 0) {
            for (var i = 0; i < SPEED_STEPS.length; i++) { if (SPEED_STEPS[i] > rate + 1e-6) { next = SPEED_STEPS[i]; break; } }
        } else {
            for (var j = SPEED_STEPS.length - 1; j >= 0; j--) { if (SPEED_STEPS[j] < rate - 1e-6) { next = SPEED_STEPS[j]; break; } }
        }
        if (next !== rate) {
            writeMediaProp(video, 'defaultPlaybackRate', next);
            writeMediaProp(video, 'playbackRate', next);
        }
        showSpeedNotice(video, next, next === rate);
    }

    // Brief on-screen badge for the speed keys, styled like the SponsorBlock
    // notice. Reused across presses so holding a key just updates the label.
    var speedNoticeTimers = null;

    function showSpeedNotice(video, rate, atLimit) {
        var host = video.closest('#movie_player, .html5-video-player') || video.parentNode;
        if (!host) return;
        var notice = host.querySelector('.wblock-tc-speed-notice');
        if (!notice) {
            notice = document.createElement('div');
            notice.className = 'wblock-tc-speed-notice';
            notice.style.cssText = 'position:absolute;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;' +
                'padding:' + (IS_IOS ? '7px 12px' : '9px 16px') + ';border-radius:9px;' +
                'background:rgba(20,20,20,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);' +
                'color:#fff;font:600 ' + (IS_IOS ? '13px' : '15px') + ' -apple-system,BlinkMacSystemFont,sans-serif;' +
                'font-variant-numeric:tabular-nums;box-shadow:0 3px 14px rgba(0,0,0,.25);' +
                'pointer-events:none;opacity:0;transition:opacity .2s';
            host.appendChild(notice);
        }
        notice.textContent = rate + '\\u00d7' + (atLimit ? (rate >= 1 ? ' (max)' : ' (min)') : '');
        // Force a reflow so a fresh badge fades in rather than popping.
        void notice.offsetWidth;
        notice.style.opacity = '1';
        if (speedNoticeTimers) { clearTimeout(speedNoticeTimers[0]); clearTimeout(speedNoticeTimers[1]); }
        speedNoticeTimers = [
            setTimeout(function () { notice.style.opacity = '0'; }, 900),
            setTimeout(function () { if (notice.parentNode) notice.remove(); }, 1200)
        ];
    }

    function onPlayerHotkey(event) {
`,
  },
  {
    name: 'speed hotkeys: key handler',
    find: `        if ((!isFs && !isCc) || !activeVideo || !activeVideo.isConnected || isTypingTarget(event.target)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
`,
    replace: `        var isFaster = key === '>';
        var isSlower = key === '<';
        if ((!isFs && !isCc && !isFaster && !isSlower) || !activeVideo || !activeVideo.isConnected || isTypingTarget(event.target)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (isFaster || isSlower) { stepPlaybackRate(activeVideo, isFaster ? 1 : -1); return; }
`,
  },
];

function count(haystack, needle) {
  return haystack.split(needle).length - 1;
}

async function loadUpstream() {
  const local = process.argv[2];
  if (local) return readFile(local, 'utf8');
  const res = await fetch(UPSTREAM);
  if (!res.ok) throw new Error(`Fetching upstream failed: HTTP ${res.status}`);
  return res.text();
}

let src = (await loadUpstream()).replace(/\r\n/g, '\n');

for (const p of PATCHES) {
  const n = count(src, p.find);
  if (n !== 1) throw new Error(`Patch "${p.name}" matched ${n} times (expected 1); upstream changed, update build.mjs`);
  src = src.replace(p.find, () => p.replace);
}

// Header: rename, add a patch revision to the version, and point updates here.
const headerEnd = src.indexOf('// ==/UserScript==');
if (!src.startsWith('// ==UserScript==') || headerEnd === -1) throw new Error('Userscript header not found');
let header = src.slice(0, headerEnd);
const body = src.slice(headerEnd);

const version = header.match(/^\/\/ @version\s+(\S+)$/m)?.[1];
if (!version) throw new Error('@version not found');

const setLine = (h, key, value) => {
  const re = new RegExp(`^// @${key}\\s.*$`, 'm');
  const line = `// @${key.padEnd(12)} ${value}`;
  if (!re.test(h)) throw new Error(`@${key} not found in header`);
  return h.replace(re, () => line);
};
header = setLine(header, 'name', NAME);
header = setLine(header, 'version', `${version}.${PATCH_REVISION}`);
header = setLine(header, 'downloadURL', `${RAW}/tube-cleaner.user.js`);
header = setLine(header, 'updateURL', `${RAW}/tube-cleaner.meta.js`);

const out = header + body;
const meta = header + '// ==/UserScript==\n';

await mkdir('dist', { recursive: true });
await writeFile('dist/tube-cleaner.user.js', out);
await writeFile('dist/tube-cleaner.meta.js', meta);
console.log(`Built ${NAME} ${version}.${PATCH_REVISION} from upstream ${version}`);
