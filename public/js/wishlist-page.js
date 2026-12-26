(function () {
  class WishlistPage {
    constructor() {
      this.container = document.getElementById("wishlistContainer");
      this.totalItems = document.getElementById("totalItems");
      this.isAuthenticated = document.body.dataset.authenticated === "true";
    }

    async init() {
      if (!this.container || !this.totalItems) return;
      if (window.wishlistManager) {
        await window.wishlistManager.ready;
      }
      await this.load();
      window.addEventListener("wishlistUpdated", () => this.load());
    }

    async load() {
      try {
        const token = document.querySelector('meta[name="csrf-token"]')?.content;
        const response = await fetch("/wishlist/get-items", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": token || "",
          },
          body: JSON.stringify({
            listingIds: window.wishlistManager?.wishlist || [],
          }),
        });
        if (!response.ok) {
          throw new Error(`Wishlist request failed (${response.status})`);
        }

        const listings = await response.json();
        if (!Array.isArray(listings)) {
          throw new Error("Wishlist response was invalid");
        }
        if (!this.isAuthenticated && window.wishlistManager) {
          window.wishlistManager.pruneWishlist(listings.map((listing) => String(listing._id)));
        }
        this.totalItems.textContent = String(listings.length);
        listings.length ? this.renderListings(listings) : this.renderEmptyState();
        window.wishlistManager?.initializeWishlistButtons();
      } catch {
        this.container.replaceChildren();
        const alert = document.createElement("div");
        alert.className = "alert alert-danger";
        alert.setAttribute("role", "alert");
        alert.textContent = "We could not load your wishlist. Please refresh and try again.";
        this.container.append(alert);
      }
    }

    renderEmptyState() {
      const wrapper = document.createElement("div");
      wrapper.className = "shell-card empty-state";

      const icon = document.createElement("div");
      icon.className = "empty-state-icon";
      const iconElement = document.createElement("i");
      iconElement.className = "fa-solid fa-heart-crack";
      icon.append(iconElement);

      const heading = document.createElement("h2");
      heading.className = "h4";
      heading.textContent = "Your wishlist is empty";
      const copy = document.createElement("p");
      copy.className = "text-soft mb-4";
      copy.textContent = "Save listings you would like to compare later.";
      const link = document.createElement("a");
      link.href = "/listings";
      link.className = "btn btn-primary";
      link.textContent = "Browse listings";

      wrapper.append(icon, heading, copy, link);
      this.container.replaceChildren(wrapper);
    }

    renderListings(listings) {
      const grid = document.createElement("div");
      grid.className = "wishlist-grid";
      listings.forEach((listing) => grid.append(this.createListingCard(listing)));
      this.container.replaceChildren(grid);
    }

    createListingCard(listing) {
      const id = String(listing._id);
      const article = document.createElement("article");
      article.className = "listing-card fade-up is-visible";

      const media = document.createElement("div");
      media.className = "listing-media";
      const image = document.createElement("img");
      const imageUrl = listing.image?.url;
      image.src = typeof imageUrl === "string" && imageUrl.startsWith("https://")
        ? imageUrl
        : "https://via.placeholder.com/800x600?text=No+Image";
      image.alt = listing.title || "Property";
      image.loading = "lazy";
      image.onerror = () => {
        image.onerror = null;
        image.src = "https://via.placeholder.com/800x600?text=Image+Unavailable";
      };

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "wishlist-btn active";
      removeButton.dataset.listingId = id;
      removeButton.setAttribute("aria-label", "Remove from wishlist");
      removeButton.setAttribute("aria-pressed", "true");
      const heart = document.createElement("i");
      heart.className = "fa-solid fa-heart";
      removeButton.append(heart);

      const badge = document.createElement("div");
      badge.className = "listing-badge";
      badge.append(this.createIcon("fa-solid fa-location-dot"));
      const location = document.createElement("span");
      location.textContent = listing.location || "Location unavailable";
      badge.append(location);
      media.append(image, removeButton, badge);

      const body = document.createElement("div");
      body.className = "listing-card-body";
      const topLine = document.createElement("div");
      topLine.className = "listing-topline mb-2";
      const link = document.createElement("a");
      link.href = `/listings/${encodeURIComponent(id)}`;
      const title = document.createElement("h3");
      title.className = "h5 mb-0";
      title.textContent = listing.title || "Untitled property";
      link.append(title);
      const price = document.createElement("span");
      price.className = "price-tag";
      price.textContent = `₹${Number(listing.price || 0).toLocaleString("en-IN")}`;
      topLine.append(link, price);

      const meta = document.createElement("div");
      meta.className = "listing-meta-row mb-3";
      const country = document.createElement("span");
      country.append(this.createIcon("fa-solid fa-earth-asia me-1"));
      country.append(document.createTextNode(listing.country || "Country unavailable"));
      const saved = document.createElement("span");
      saved.append(this.createIcon("fa-solid fa-heart me-1"));
      saved.append(document.createTextNode("Saved for later"));
      meta.append(country, saved);

      const description = document.createElement("p");
      description.className = "listing-description mb-3";
      const text = listing.description || "No description available.";
      description.textContent = text.length > 110 ? `${text.substring(0, 110)}...` : text;

      const footer = document.createElement("div");
      footer.className = "listing-footer-row";
      const note = document.createElement("span");
      note.className = "text-soft";
      note.textContent = "Saved property";
      const view = document.createElement("a");
      view.href = link.href;
      view.className = "btn btn-outline-primary btn-sm";
      view.textContent = "View details";
      footer.append(note, view);

      body.append(topLine, meta, description, footer);
      article.append(media, body);
      return article;
    }

    createIcon(className) {
      const icon = document.createElement("i");
      icon.className = className;
      icon.setAttribute("aria-hidden", "true");
      return icon;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    new WishlistPage().init();
  });
})();
