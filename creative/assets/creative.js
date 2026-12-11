/* /creative — small enhancements only. The pages read and navigate without it. */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  function setToggle(btn, playing) {
    var verb = playing ? "Pause" : "Play";
    btn.firstElementChild.textContent = verb;
    btn.setAttribute("aria-label", verb + " " + btn.getAttribute("data-toggle"));
  }
  function play(video) {
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
  }

  /* ---- entry reel: four real pieces, tied to the four case links ---- */
  var reel = document.querySelector("[data-reel]");
  if (reel) {
    var slides = reel.querySelectorAll("[data-slide]");
    var entries = document.querySelectorAll("[data-entry]");
    var cap = reel.querySelector("[data-cap]");
    var toggle = reel.querySelector("[data-toggle]");
    var flip = reel.querySelector("[data-flip]");
    var flipCap = reel.querySelector("[data-flip-cap]");
    var video = reel.querySelector("video");
    var HOLD = 5200;
    var current = 0;
    var frame = 0;
    var playing = !reduce.matches;
    var slideTimer = 0;
    var flipTimer = 0;
    var visible = true;

    var show = function (i) {
      current = i;
      for (var s = 0; s < slides.length; s++) {
        slides[s].classList.toggle("is-on", s === i);
        if (entries[s]) entries[s].classList.toggle("is-on", s === i);
      }
      cap.textContent = slides[i].getAttribute("data-caption");
      if (video) {
        if (slides[i].contains(video) && playing && visible) play(video);
        else video.pause();
      }
    };
    var tickFlip = function () {
      frame = (frame + 1) % 11;
      flip.style.setProperty("--i", frame);
      if (flipCap) flipCap.textContent = "section " + ("00" + frame * 30).slice(-3) + " / 300";
    };
    var stop = function () {
      clearInterval(slideTimer);
      clearInterval(flipTimer);
      slideTimer = flipTimer = 0;
      if (video) video.pause();
    };
    var start = function () {
      stop();
      if (!playing || !visible) return;
      slideTimer = setInterval(function () {
        show((current + 1) % slides.length);
      }, HOLD);
      if (flip) flipTimer = setInterval(tickFlip, 420);
      if (video && slides[current].contains(video)) play(video);
    };

    toggle.addEventListener("click", function () {
      playing = !playing;
      setToggle(toggle, playing);
      start();
    });
    for (var e = 0; e < entries.length; e++) {
      (function (i) {
        var preview = function () {
          show(i);
          start();
        };
        entries[i].addEventListener("pointerenter", preview);
        entries[i].addEventListener("focus", preview);
      })(e);
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (items) {
        visible = items[0].isIntersecting;
        start();
      }).observe(reel);
    }
    document.addEventListener("visibilitychange", function () {
      visible = !document.hidden;
      start();
    });
    reduce.addEventListener("change", function () {
      playing = !reduce.matches;
      setToggle(toggle, playing);
      start();
    });
    setToggle(toggle, playing);
    show(0);
    start();
  }

  /* ---- looping clips: play in view, rest on the poster otherwise ---- */
  var clips = document.querySelectorAll("[data-clip]");
  for (var c = 0; c < clips.length; c++) {
    (function (clip) {
      var v = clip.querySelector("video");
      var btn = clip.querySelector("[data-toggle]");
      var wanted = !reduce.matches;
      var inView = false;
      var sync = function () {
        if (wanted && inView) play(v);
        else v.pause();
        setToggle(btn, wanted);
      };
      btn.addEventListener("click", function () {
        wanted = !wanted;
        if (!wanted && reduce.matches) v.load();
        sync();
      });
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(
          function (items) {
            inView = items[0].isIntersecting;
            sync();
          },
          { threshold: 0.25 }
        ).observe(clip);
      } else {
        inView = true;
      }
      sync();
    })(clips[c]);
  }

  /* ---- demo video: a poster link that loads the player only on click ---- */
  var yts = document.querySelectorAll("[data-yt]");
  for (var y = 0; y < yts.length; y++) {
    yts[y].addEventListener("click", function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button) return;
      ev.preventDefault();
      var a = ev.currentTarget;
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + a.getAttribute("data-yt") + "?autoplay=1&rel=0&modestbranding=1";
      f.title = a.getAttribute("data-title");
      f.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture";
      f.allowFullscreen = true;
      var box = document.createElement("div");
      box.className = "yt";
      box.appendChild(f);
      a.replaceWith(box);
      f.focus();
    });
  }
})();
