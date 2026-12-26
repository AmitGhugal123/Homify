(function () {
  const root = document.documentElement;
  const body = document.body;
  const navbar = document.querySelector("[data-navbar]");
  const darkToggle = document.querySelector("[data-theme-toggle]");
  const backToTop = document.querySelector("[data-back-to-top]");

  document.addEventListener("error", (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.fallbackSrc) return;
    image.src = image.dataset.fallbackSrc;
    delete image.dataset.fallbackSrc;
  }, true);

  function setTheme(theme) {
    if (theme !== "light" && theme !== "dark") return;
    root.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("homify-theme", theme);
    } catch {
      // Theme remains active for this page even if persistence is unavailable.
    }

    if (darkToggle) {
      const icon = darkToggle.querySelector("i");
      const label = darkToggle.querySelector("[data-theme-label]");
      const isDark = theme === "dark";

      darkToggle.setAttribute("aria-pressed", String(isDark));
      if (icon) {
        icon.className = isDark ? "fa-solid fa-sun" : "fa-solid fa-moon";
      }
      if (label) {
        label.textContent = isDark ? "Light mode" : "Dark mode";
      }
    }
  }

  function initTheme() {
    let storedTheme;
    try {
      storedTheme = localStorage.getItem("homify-theme");
    } catch {
      storedTheme = null;
    }
    const initialTheme = storedTheme === "dark" ? "dark" : "light";
    setTheme(initialTheme);
  }

  function initScrollUi() {
    const handleScroll = () => {
      const isScrolled = window.scrollY > 12;

      if (navbar) {
        navbar.classList.toggle("is-scrolled", isScrolled);
      }

      if (backToTop) {
        backToTop.classList.toggle("is-visible", window.scrollY > 420);
      }
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
  }

  function initFadeUps() {
    const items = document.querySelectorAll(".fade-up");
    if (!items.length || !("IntersectionObserver" in window)) {
      items.forEach((item) => item.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    items.forEach((item) => observer.observe(item));
  }

  function initValidation() {
    const forms = document.querySelectorAll(".needs-validation");
    forms.forEach((form) => {
      form.addEventListener("submit", (event) => {
        const minPrice = form.querySelector("[data-price-min]");
        const maxPrice = form.querySelector("[data-price-max]");
        if (minPrice && maxPrice) {
          const invalidRange = minPrice.value !== "" && maxPrice.value !== ""
            && Number(minPrice.value) > Number(maxPrice.value);
          maxPrice.setCustomValidity(invalidRange ? "Maximum price must be greater than or equal to minimum price." : "");
        }
        if (!form.checkValidity()) {
          event.preventDefault();
          event.stopPropagation();
          form.classList.add("was-validated");
          return;
        }

        form.classList.add("was-validated");
        const submitButton = form.querySelector('button[type="submit"]');
        if (submitButton) {
          submitButton.disabled = true;
          submitButton.setAttribute("aria-busy", "true");
          submitButton.textContent = form.dataset.loadingText || "Please wait...";
        }
      });
    });
  }

  function initAutoDismissAlerts() {
    document.querySelectorAll("[data-auto-dismiss]").forEach((alert) => {
      const timeout = Number(alert.getAttribute("data-auto-dismiss")) || 5000;
      window.setTimeout(() => {
        if (!alert.isConnected) return;
        if (window.bootstrap?.Alert) {
          const instance = bootstrap.Alert.getOrCreateInstance(alert);
          instance.close();
        } else {
          alert.remove();
        }
      }, timeout);
    });
  }

  function initPasswordToggles() {
    document.querySelectorAll("[data-password-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const targetId = button.getAttribute("data-password-toggle");
        const input = document.getElementById(targetId);
        if (!input) return;

        const reveal = input.type === "password";
        input.type = reveal ? "text" : "password";
        button.setAttribute("aria-pressed", String(reveal));
        button.setAttribute("aria-label", reveal ? "Hide password" : "Show password");

        const icon = button.querySelector("i");
        if (icon) {
          icon.className = reveal ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
        }
      });
    });
  }

  function initListingFilters() {
    const form = document.querySelector("[data-listing-filters]");
    if (!form) return;

    const minInput = form.querySelector("[data-price-min]");
    const maxInput = form.querySelector("[data-price-max]");
    const syncRangeConstraints = () => {
      if (!minInput || !maxInput) return;
      minInput.setCustomValidity("");
      maxInput.setCustomValidity("");
      if (minInput.value !== "" && maxInput.value !== "" && Number(minInput.value) > Number(maxInput.value)) {
        maxInput.setCustomValidity("Maximum price must be greater than or equal to minimum price.");
      }
    };
    syncRangeConstraints();
    [minInput, maxInput].forEach((input) => {
      if (input) input.addEventListener("input", syncRangeConstraints);
    });
  }

  function initDestructiveActionConfirmation() {
    document.querySelectorAll("form").forEach((form) => {
      form.addEventListener("submit", (event) => {
        const submitter = event.submitter;
        const confirmationMessage = submitter?.dataset.confirm || form.dataset.confirm;
        if (!confirmationMessage) return;
        if (!window.confirm(confirmationMessage)) {
          event.preventDefault();
          return;
        }
        if (submitter) {
          submitter.disabled = true;
          submitter.setAttribute("aria-busy", "true");
          submitter.textContent = "Working...";
        }
      });
    });
  }

  function initBackToTop() {
    if (!backToTop) return;
    backToTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initScrollUi();
    initFadeUps();
    initValidation();
    initAutoDismissAlerts();
    initPasswordToggles();
    initListingFilters();
    initBackToTop();
    initDestructiveActionConfirmation();

    if (darkToggle) {
      darkToggle.addEventListener("click", () => {
        const nextTheme = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
        setTheme(nextTheme);
      });
    }

    // keep aria-pressed and label in sync on load
    if (darkToggle) {
      const isDark = root.getAttribute('data-theme') === 'dark';
      darkToggle.setAttribute('aria-pressed', String(isDark));
      const lbl = darkToggle.querySelector('[data-theme-label]');
      if (lbl) lbl.textContent = isDark ? 'Light mode' : 'Dark mode';
      const ic = darkToggle.querySelector('i');
      if (ic) ic.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    }

    body.classList.add("app-ready");
  });
})();
