// ==UserScript==
// @name         Tube Cleaner Playback Speed Add-on
// @namespace    jipumarino
// @version      1.1.0
// @description  Add-on for Tube Cleaner: < and > step YouTube playback speed through 1x/1.25x/1.5x/2x, , and . toggle 1x/2x, with a short on-screen badge. Runs alongside the original.
// @homepageURL  https://github.com/jipumarino/tube-cleaner
// @match        https://www.youtube.com/*
// @match        https://youtube.com/*
// @match        https://m.youtube.com/*
// @run-at       document-start
// @inject-into  page
// @downloadURL  https://raw.githubusercontent.com/jipumarino/tube-cleaner/main/tube-cleaner-speed-addon.user.js
// @updateURL    https://raw.githubusercontent.com/jipumarino/tube-cleaner/main/tube-cleaner-speed-addon.user.js
// ==/UserScript==

(function () {
    'use strict';

    // The speeds < and > step through.
    var SPEED_STEPS = [1, 1.25, 1.5, 2];

    // Tube Cleaner wraps the playbackRate setters and drops writes from page
    // script while it "locks" the active video. Its own writes go through the
    // untouched native setter, so this add-on does the same: lift the lock
    // flag for the duration of the write, and if that is not enough (Tube
    // Cleaner renamed the flag, say), use a native setter from a clean frame.
    var cleanProto = null;

    function cleanMediaProto() {
        if (cleanProto) return cleanProto;
        try {
            var frame = document.createElement('iframe');
            frame.style.display = 'none';
            frame.setAttribute('aria-hidden', 'true');
            (document.body || document.documentElement).appendChild(frame);
            cleanProto = frame.contentWindow.HTMLMediaElement.prototype;
        } catch (e) { cleanProto = null; }
        return cleanProto;
    }

    function nativeSet(video, prop, value) {
        var proto = cleanMediaProto();
        var desc = proto && Object.getOwnPropertyDescriptor(proto, prop);
        if (desc && desc.set) desc.set.call(video, value);
        else video[prop] = value;
    }

    function setRate(video, rate) {
        var locked = video._wblockPlaybackLocked;
        try {
            if (locked) video._wblockPlaybackLocked = false;
            video.defaultPlaybackRate = rate;
            video.playbackRate = rate;
        } catch (e) {
        } finally {
            if (locked) video._wblockPlaybackLocked = locked;
        }
        if (Math.abs(video.playbackRate - rate) > 1e-6) {
            try { nativeSet(video, 'defaultPlaybackRate', rate); nativeSet(video, 'playbackRate', rate); } catch (e) {}
        }
    }

    function currentVideo() {
        var videos = document.querySelectorAll('#movie_player video, .html5-video-player video, video');
        var best = null, bestArea = 0;
        for (var i = 0; i < videos.length; i++) {
            var v = videos[i];
            if (!v.isConnected) continue;
            var r = v.getBoundingClientRect();
            var area = r.width * r.height;
            if (area > bestArea) { best = v; bestArea = area; }
        }
        return best;
    }

    function isTypingTarget(target) {
        if (!target || target.nodeType !== 1) return false;
        if (target.isContentEditable) return true;
        var tag = target.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    }

    // Brief badge styled like Tube Cleaner's SponsorBlock notice. Reused across
    // presses so holding a key just updates the label.
    var noticeTimers = null;

    function showNotice(video, rate, limit) {
        var host = video.closest('#movie_player, .html5-video-player') || video.parentNode;
        if (!host) return;
        var small = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
        var notice = host.querySelector('.tc-speed-addon-notice');
        if (!notice) {
            notice = document.createElement('div');
            notice.className = 'tc-speed-addon-notice';
            notice.style.cssText = 'position:absolute;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;' +
                'padding:' + (small ? '7px 12px' : '9px 16px') + ';border-radius:9px;' +
                'background:rgba(20,20,20,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);' +
                'color:#fff;font:600 ' + (small ? '13px' : '15px') + ' -apple-system,BlinkMacSystemFont,sans-serif;' +
                'font-variant-numeric:tabular-nums;box-shadow:0 3px 14px rgba(0,0,0,.25);' +
                'pointer-events:none;opacity:0;transition:opacity .2s';
            host.appendChild(notice);
        }
        notice.textContent = rate + '×' + (limit ? ' (' + limit + ')' : '');
        // Force a reflow so a fresh badge fades in rather than popping.
        void notice.offsetWidth;
        notice.style.opacity = '1';
        if (noticeTimers) { clearTimeout(noticeTimers[0]); clearTimeout(noticeTimers[1]); }
        noticeTimers = [
            setTimeout(function () { notice.style.opacity = '0'; }, 900),
            setTimeout(function () { if (notice.parentNode) notice.remove(); }, 1200)
        ];
    }

    function step(video, direction) {
        var rate = Number(video.playbackRate) || 1;
        var next = rate;
        if (direction > 0) {
            for (var i = 0; i < SPEED_STEPS.length; i++) { if (SPEED_STEPS[i] > rate + 1e-6) { next = SPEED_STEPS[i]; break; } }
        } else {
            for (var j = SPEED_STEPS.length - 1; j >= 0; j--) { if (SPEED_STEPS[j] < rate - 1e-6) { next = SPEED_STEPS[j]; break; } }
        }
        if (next !== rate) setRate(video, next);
        showNotice(video, next, next === rate ? (direction > 0 ? 'max' : 'min') : '');
    }

    // , and . flip between 1x and 2x: 1x goes to 2x, anything else back to 1x.
    function toggle(video) {
        var rate = Number(video.playbackRate) || 1;
        var next = Math.abs(rate - 1) < 1e-6 ? 2 : 1;
        setRate(video, next);
        showNotice(video, next, '');
    }

    // Capture on window runs before Tube Cleaner's and YouTube's document
    // listeners; stopping the event there keeps YouTube from also stepping
    // the speed, so one press is always exactly one step.
    window.addEventListener('keydown', function (event) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        var key = event.key;
        if (key !== '<' && key !== '>' && key !== ',' && key !== '.') return;
        if (isTypingTarget(event.target)) return;
        var video = currentVideo();
        if (!video) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (key === ',' || key === '.') toggle(video);
        else step(video, key === '>' ? 1 : -1);
    }, true);
})();
