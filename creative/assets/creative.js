/* /creative: small enhancements. Every page reads and navigates without this file. */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  function play(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }

  /* Home: a list row and its image tile light up together. */
  var frames = document.querySelectorAll(".frame-kind");
  for (var f = 0; f < frames.length; f++) {
    (function (frame) {
      var tiles = frame.querySelector(".tiles");
      if (!tiles) return;
      function set(slug, on) {
        var tile = frame.querySelector('.tile[data-for="' + slug + '"]');
        var entry = frame.querySelector('.entry[data-slug="' + slug + '"]');
        if (tile) tile.classList.toggle("is-on", on);
        if (entry) entry.classList.toggle("is-on", on);
        tiles.classList.toggle("has-on", on && !!tile);
      }
      function bind(el, slug) {
        el.addEventListener("pointerenter", function () { set(slug, true); });
        el.addEventListener("pointerleave", function () { set(slug, false); });
        el.addEventListener("focusin", function () { set(slug, true); });
        el.addEventListener("focusout", function () { set(slug, false); });
      }
      var entries = frame.querySelectorAll(".entry[data-slug]");
      for (var i = 0; i < entries.length; i++) bind(entries[i], entries[i].getAttribute("data-slug"));
      var ts = frame.querySelectorAll(".tile[data-for]");
      for (var j = 0; j < ts.length; j++) bind(ts[j], ts[j].getAttribute("data-for"));
    })(frames[f]);
  }

  /* Looping clips: play while in view, rest on the poster otherwise or when motion is reduced. */
  var clips = document.querySelectorAll("[data-clip]");
  for (var c = 0; c < clips.length; c++) {
    (function (clip) {
      var v = clip.querySelector("video");
      var btn = clip.querySelector("[data-toggle]");
      var wanted = !reduce.matches;
      var inView = false;
      function sync() {
        if (wanted && inView) play(v); else v.pause();
        var verb = wanted ? "Pause" : "Play";
        btn.firstElementChild.textContent = verb;
        btn.setAttribute("aria-label", verb + " " + btn.getAttribute("data-toggle"));
      }
      btn.addEventListener("click", function () { wanted = !wanted; sync(); });
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (items) { inView = items[0].isIntersecting; sync(); }, { threshold: 0.25 }).observe(clip);
      } else { inView = true; }
      sync();
    })(clips[c]);
  }

  /* Demo video: a poster link; the player is only loaded on click. */
  var yts = document.querySelectorAll("[data-yt]");
  for (var y = 0; y < yts.length; y++) {
    yts[y].addEventListener("click", function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return;
      ev.preventDefault();
      var a = ev.currentTarget;
      var fr = document.createElement("iframe");
      fr.src = "https://www.youtube-nocookie.com/embed/" + a.getAttribute("data-yt") + "?autoplay=1&rel=0&modestbranding=1";
      fr.title = a.getAttribute("data-title");
      fr.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen";
      fr.allowFullscreen = true;
      var box = document.createElement("div");
      box.className = "yt";
      box.appendChild(fr);
      a.replaceWith(box);
      fr.focus();
    });
  }
})();
