class WishlistManager {
  constructor() {
    this.storageKey = "homify-wishlist";
    this.wishlist = this.loadWishlist();
    this.isAuthenticated = document.body.dataset.authenticated === "true";
    this.boundButtons = new WeakSet();
    this.initializeWishlistButtons();
    this.updateWishlistBadge();
    this.ready = this.syncAuthenticatedWishlist();
  }

  loadWishlist() {
    try {
      const stored = localStorage.getItem(this.storageKey);
      const parsed = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed)
        ? [...new Set(parsed.filter((id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id)))].slice(0, 100)
        : [];
    } catch {
      return [];
    }
  }

  saveWishlist() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.wishlist));
    } catch {
      this.showNotification("Your browser could not save the guest wishlist.", "danger");
    }
    this.updateWishlistBadge();
    window.dispatchEvent(new CustomEvent("wishlistUpdated", { detail: this.wishlist }));
  }

  pruneWishlist(validIds) {
    const valid = new Set(validIds);
    const pruned = this.wishlist.filter((id) => valid.has(id));
    if (pruned.length === this.wishlist.length) return;

    this.wishlist = pruned;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.wishlist));
    } catch {
      this.showNotification("Your browser could not update the guest wishlist.", "danger");
    }
    this.updateWishlistBadge();
  }

  async request(url, body) {
    const token = document.querySelector('meta[name="csrf-token"]')?.content;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": token || "",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`Wishlist request failed (${response.status})`);
    }
    return response.json();
  }

  async syncAuthenticatedWishlist() {
    if (!this.isAuthenticated) return;
    try {
      const result = await this.request("/wishlist/sync", { listingIds: this.wishlist });
      this.wishlist = result.listingIds;
      this.saveWishlist();
      this.initializeWishlistButtons();
    } catch {
      this.showNotification("Your account wishlist could not be synchronized.", "danger");
    }
  }

  initializeWishlistButtons() {
    document.querySelectorAll(".wishlist-btn").forEach((button) => {
      const listingId = button.dataset.listingId;
      this.updateButtonIcon(button, listingId);

      if (!listingId || this.boundButtons.has(button)) return;
      button.addEventListener("click", (event) => this.toggleWishlist(event, button, listingId));
      this.boundButtons.add(button);
    });
  }

  updateButtonIcon(button, listingId) {
    const icon = button.querySelector("i");
    const active = this.isInWishlist(listingId);

    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", active ? "Remove from wishlist" : "Add to wishlist");

    if (icon) {
      icon.classList.toggle("fa-solid", active);
      icon.classList.toggle("fa-regular", !active);
    }
  }

  async toggleWishlist(event, button, listingId) {
    event.preventDefault();
    event.stopPropagation();
    if (button.disabled) return;
    button.disabled = true;

    const wasSaved = this.isInWishlist(listingId);
    if (!wasSaved && this.wishlist.length >= 100) {
      this.showNotification("A wishlist can contain up to 100 listings.", "warning");
      button.disabled = false;
      return;
    }
    try {
      if (this.isAuthenticated) {
        await this.request(`/wishlist/${wasSaved ? "remove" : "add"}/${encodeURIComponent(listingId)}`, {});
      }
      this.wishlist = wasSaved
        ? this.wishlist.filter((id) => id !== listingId)
        : [...this.wishlist, listingId];
      this.saveWishlist();
      this.initializeWishlistButtons();
      this.showNotification(wasSaved ? "Removed from wishlist" : "Added to wishlist", "success");
    } catch {
      this.showNotification("The wishlist could not be updated. Please try again.", "danger");
    } finally {
      button.disabled = false;
    }
  }

  isInWishlist(listingId) {
    return this.wishlist.includes(listingId);
  }

  updateWishlistBadge() {
    const badge = document.getElementById("wishlistBadge");
    const count = document.getElementById("wishlistCount");
    if (!badge || !count) return;

    count.textContent = String(this.wishlist.length);
    badge.classList.toggle("d-none", this.wishlist.length === 0);
  }

  showNotification(message, type = "info") {
    const alert = document.createElement("div");
    alert.className = `alert alert-${type} position-fixed wishlist-notification`;
    alert.setAttribute("role", "status");
    alert.textContent = message;

    document.body.appendChild(alert);
    window.setTimeout(() => alert.remove(), 2800);
  }
}

let wishlistManager;

document.addEventListener("DOMContentLoaded", () => {
  wishlistManager = new WishlistManager();
  window.wishlistManager = wishlistManager;
});

window.addEventListener("storage", (event) => {
  if (!wishlistManager || event.key !== wishlistManager.storageKey) return;
  wishlistManager.wishlist = wishlistManager.loadWishlist();
  wishlistManager.initializeWishlistButtons();
  wishlistManager.updateWishlistBadge();
});
