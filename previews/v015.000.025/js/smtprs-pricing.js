(function () {
    "use strict";

    var cadence = document.querySelector("[data-pricing-cadence]");
    var annual = document.getElementById("pricing-annual");
    var volumeControl = document.querySelector("[data-pricing-volume]");
    var proVolume = document.getElementById("pricing-pro-volume");
    var proCard = proVolume.closest("[data-pricing-card]");
    var cards = document.querySelectorAll("[data-pricing-card]");
    var number = new Intl.NumberFormat("en-US");
    var dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

    function formatPrice(cents) {
        return dollars.format(cents / 100).replace(/\.00$/, "");
    }

    function renderPricing() {
        var proOffer = proVolume.selectedOptions[0];
        var credits = Number(proOffer.value);
        proCard.querySelector("[data-pro-credits]").textContent = number.format(credits) + " credits per month";
        var fullChecks = number.format(Math.floor(credits / 3));
        var deepChecks = number.format(Math.floor(credits / 5));
        proCard.querySelector("[data-pro-checks]").textContent = fullChecks + " Full or " + deepChecks + " Deep checks";

        cards.forEach(function (card) {
            var offer = card === proCard ? proOffer : card;
            var monthlyCents = Number(offer.dataset.monthlyCents);
            var annualCents = monthlyCents * 11;
            var price = annual.checked ? Math.round(annualCents / 12) : monthlyCents;
            var charge = card.querySelector("[data-pricing-charge]");
            card.querySelector("[data-pricing-amount]").textContent = formatPrice(price);
            charge.hidden = !annual.checked;
            charge.textContent = annual.checked
                ? formatPrice(annualCents) + (card.hasAttribute("data-pricing-quote") ? " per year by quote" : " billed annually")
                : "";
        });
    }

    document.querySelectorAll("[data-pricing-intent]").forEach(function (link) {
        link.addEventListener("click", function () {
            var size = link.dataset.pricingIntent;
            if (size === "pro") size += "_" + proVolume.value;
            try {
                sessionStorage.setItem("paravane-pricing-offer", size + (annual.checked ? "_annual" : "_monthly"));
            } catch (err) {
                // The billing page still offers the same choices if browser storage is unavailable.
            }
        });
    });

    cadence.addEventListener("change", renderPricing);
    proVolume.addEventListener("change", renderPricing);
    window.addEventListener("pageshow", renderPricing);
    renderPricing();
    cadence.hidden = false;
    volumeControl.hidden = false;
})();
