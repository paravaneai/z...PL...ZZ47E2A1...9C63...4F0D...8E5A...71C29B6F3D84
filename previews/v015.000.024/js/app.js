(function () {
    "use strict";

    var localHostnames = ["localhost", "127.0.0.1", "::1"];
    var API_BASE = window.PARAVANE_API_BASE ||
        (localHostnames.indexOf(window.location.hostname) >= 0 ? "" : "https://api.paravane.io");
    var pageTransitionStateKey = "paravane-page-transition";
    var transitionTiming = readRouteTransitionTiming();
    var transitionReadyAt = Date.now() + transitionTiming.minimumDisplayMs;
    var transitionHideTimer = null;
    var routeLoaderFrameDurationMs = 120;
    var routeLoaderFrames = {
        dark: [
            "../../../shared/53/5379caf98dc03f58295f0478bbea0ec723e97bd443ddd5f4bfc6e946ae659fbe.svg",
            "../../../shared/39/3923b030634e2794db68f07b28613082370255f3c478a2c470dc429e34065440.svg",
            "../../../shared/92/92fdc67d3c9b32e088d84ea9f688d36fec17c19ac666babd7d11d14b68ac0883.svg",
            "../../../shared/81/8112244f5cbf981ee70cf8fb19c1be4b389621c299752058ffcf4fa89930f228.svg",
            "../../../shared/07/077bd53154b7b56f5cfe4ee96196ebd2f71ddfbdcf9ccff986afa7c442475071.svg",
            "../../../shared/74/74672dcdbdcd8ee20497f4b6d92f33cec13f4f86034d2a7c64a5c1b627065530.svg",
            "../../../shared/76/76010f0394048a52ec556035630d91c9204895f9c94f9fe83fb61d8fb9ecd180.svg"
        ],
        light: [
            "../../../shared/76/76010f0394048a52ec556035630d91c9204895f9c94f9fe83fb61d8fb9ecd180.svg",
            "../../../shared/32/32f95ab33901c5b3673014d6a099a2eb64a6a08886d253e8b75f97e51cc8a410.svg",
            "../../../shared/7a/7a99ec1693d4a5cf323e903cce10078291130bf33c35e3e29a30538fa1ec19f7.svg",
            "../../../shared/6a/6a4e3e2b34311dfe4d063877e5c9884da41643fe1e0f7568dd19ba2aa5dc53bd.svg",
            "../../../shared/22/22bc214ca99f35008f34c0fc8c8f3a020eb9bbab7562a5400fa2e742f0a14b72.svg",
            "../../../shared/cb/cbf843fcd47f864d97d926532b30a471a95893e6f376c47c5545e1e7e081ced0.svg",
            "../../../shared/53/5379caf98dc03f58295f0478bbea0ec723e97bd443ddd5f4bfc6e946ae659fbe.svg"
        ]
    };
    var routeLoaderFrameTimer = null;
    var loginRedirectStarted = false;
    var apiKeySecretStorageKey = "paravane-app-api-key-secrets-session-v1";
    var apiKeyRowsByRef = {};
    var apiKeyCreateState = { disabled: false, message: "" };
    var portalSession = null;
    var apiKeyItems = [];
    var apiKeyFilter = "active";
    var usageEventsState = { items: [], profile: "all", page: 1, pageSize: 10 };
    var apiKeyPlanLimits = {
        FREE: 1,
        BASIC: 1,
        PRO: 3,
        SCALE: 5,
        BUSINESS: 10
    };

    function $(selector, root) {
        return (root || document).querySelector(selector);
    }

    function $all(selector, root) {
        return Array.prototype.slice.call((root || document).querySelectorAll(selector));
    }

    function activeRouteLoaderFrames() {
        var theme = document.documentElement.getAttribute("data-theme");
        return routeLoaderFrames[theme] || routeLoaderFrames.dark;
    }

    function stopRouteLoaderAnimation() {
        window.clearInterval(routeLoaderFrameTimer);
        routeLoaderFrameTimer = null;
    }

    function startRouteLoaderAnimation() {
        var frameNode = $(".app-route-svg-frame");
        var frames = activeRouteLoaderFrames();
        var frameIndex = 0;
        var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        stopRouteLoaderAnimation();
        if (!frameNode || !frames.length) return;

        frameNode.src = frames[frameIndex];

        frames.forEach(function (framePath) {
            var frame = new Image();
            frame.src = framePath;
        });

        if (reducedMotion) return;

        routeLoaderFrameTimer = window.setInterval(function () {
            frameIndex = (frameIndex + 1) % frames.length;
            frameNode.src = frames[frameIndex];
        }, routeLoaderFrameDurationMs);
    }

    function transitionMilliseconds(name, fallback) {
        var raw = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        var value = parseFloat(raw);
        if (!raw || !isFinite(value)) return fallback;
        if (/s$/i.test(raw) && !/ms$/i.test(raw)) return value * 1000;
        return value;
    }

    function readRouteTransitionTiming() {
        return {
            minimumDisplayMs: Math.min(transitionMilliseconds("--route-transition-min-display-ms", 420), 520),
            removalTransitionMs: Math.min(transitionMilliseconds("--route-transition-overlay-ms", 240), 280),
            navigationDelayMs: Math.max(Math.min(transitionMilliseconds("--route-transition-navigation-delay-ms", 240), 280), routeLoaderFrameDurationMs * 2)
        };
    }

    function targetUrlNoHash(url) {
        return url.origin + url.pathname + url.search;
    }

    function writePageArrivalState(url) {
        try {
            window.sessionStorage.setItem(pageTransitionStateKey, JSON.stringify({
                target: targetUrlNoHash(url),
                startedAt: Date.now()
            }));
        } catch (err) {}
    }

    function isEligiblePagePath(pathname) {
        return pathname === "/" || /\.html$/i.test(pathname);
    }

    function isPlatformPathname(pathname) {
        return pathname === "/" || pathname === "../index.html";
    }

    function cameFromPlatform() {
        if (!document.referrer) return false;
        try {
            var referrer = new URL(document.referrer);
            return referrer.origin === window.location.origin && isPlatformPathname(referrer.pathname);
        } catch (err) {
            return false;
        }
    }

    function clearAppTransitionNow() {
        window.clearTimeout(transitionHideTimer);
        stopRouteLoaderAnimation();
        $all(".app-route-backdrop, .app-route-loader").forEach(function (el) {
            el.hidden = true;
            el.setAttribute("aria-hidden", "true");
            el.style.opacity = "0";
            el.style.visibility = "hidden";
        });
        document.documentElement.classList.remove("app-is-booting", "app-is-leaving");
        document.documentElement.classList.add("app-is-ready");
    }

    function setText(selector, value, root) {
        var el = $(selector, root);
        if (el) el.textContent = value == null || value === "" ? "Not available" : String(value);
    }

    function setOptionalText(selector, value, root) {
        var el = $(selector, root);
        if (!el) return;
        el.textContent = value == null ? "" : String(value);
        el.hidden = !el.textContent.trim();
    }

    function setStatus(message, state) {
        var el = $("[data-app-status]");
        if (!el) return;
        el.textContent = message || "";
        el.hidden = !message;
        el.classList.remove("is-success", "is-error", "is-loading");
        if (state && message) el.classList.add("is-" + state);
    }

    function showAppTransition() {
        transitionTiming = readRouteTransitionTiming();
        transitionReadyAt = Date.now() + transitionTiming.minimumDisplayMs;
        window.clearTimeout(transitionHideTimer);
        $all(".app-route-backdrop, .app-route-loader").forEach(function (el) {
            el.hidden = false;
            el.setAttribute("aria-hidden", el.classList.contains("app-route-loader") ? "false" : "true");
            el.style.opacity = "1";
            el.style.visibility = "visible";
        });
        startRouteLoaderAnimation();
        document.documentElement.classList.remove("app-is-ready");
        document.documentElement.classList.add("app-is-leaving");
    }

    function hideAppTransition() {
        transitionTiming = readRouteTransitionTiming();
        var remaining = Math.max(0, transitionReadyAt - Date.now());
        window.clearTimeout(transitionHideTimer);
        transitionHideTimer = window.setTimeout(function () {
            stopRouteLoaderAnimation();
            window.requestAnimationFrame(function () {
                $all(".app-route-backdrop, .app-route-loader").forEach(function (el) {
                    el.setAttribute("aria-hidden", "true");
                    el.style.opacity = "0";
                    el.style.visibility = "hidden";
                    window.setTimeout(function () {
                        if (document.documentElement.classList.contains("app-is-ready")) {
                            el.hidden = true;
                        }
                    }, transitionTiming.removalTransitionMs);
                });
                document.documentElement.classList.remove("app-is-booting", "app-is-leaving");
                document.documentElement.classList.add("app-is-ready");
            });
        }, remaining);
    }

    function shouldTransitionLink(link, event) {
        if (!link || event.defaultPrevented || event.button !== 0) return false;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
        if (link.target && link.target !== "_self") return false;
        if (link.hasAttribute("download")) return false;
        if (link.getAttribute("href") && link.getAttribute("href").charAt(0) === "#") return false;
        if (link.getAttribute("href") && /^(mailto|tel|sms|javascript):/i.test(link.getAttribute("href"))) return false;

        var url;
        try {
            url = new URL(link.href, window.location.href);
        } catch (err) {
            return false;
        }

        if (url.origin !== window.location.origin) return false;
        if (url.pathname === window.location.pathname && url.search === window.location.search) return false;
        if (!isEligiblePagePath(url.pathname)) return false;
        return true;
    }

    function beginAppNavigation(url) {
        transitionTiming = readRouteTransitionTiming();
        writePageArrivalState(url);

        if (isPlatformPathname(url.pathname)) {
            document.documentElement.classList.remove("app-is-ready");
            document.documentElement.classList.add("app-is-leaving");
            window.setTimeout(function () {
                window.location.href = url.href;
            }, transitionTiming.navigationDelayMs);
            return;
        }

        showAppTransition();
        window.setTimeout(function () {
            window.location.href = url.href;
        }, transitionTiming.navigationDelayMs);
    }

    function initAppTransitions() {
        document.addEventListener("click", function (event) {
            var link = event.target.closest ? event.target.closest("a[href]") : null;
            var url;
            if (shouldTransitionLink(link, event)) {
                try {
                    url = new URL(link.href, window.location.href);
                } catch (err) {
                    return;
                }
                event.preventDefault();
                beginAppNavigation(url);
            }
        });

        window.addEventListener("pageshow", function () {
            document.documentElement.classList.remove("app-is-leaving");
        });
    }

    function escapeHtml(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"../g, "&quot;")
            .replace(/'../g, "&#39;");
    }

    function formatDate(value) {
        if (!value) return "Not available";
        var date = new Date(value);
        if (Number.isNaN(date.getTime())) return "Unknown";
        return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    }

    function formatNumber(value) {
        var number = Number(value || 0);
        return number.toLocaleString();
    }

    function formatCurrencyMinor(amount, currency) {
        var value = Number(amount || 0) / 100;
        try {
            return new Intl.NumberFormat(undefined, {
                style: "currency",
                currency: String(currency || "usd").toUpperCase(),
                maximumFractionDigits: value % 1 ? 2 : 0
            }).format(value);
        } catch (err) {
            return "$" + value.toFixed(value % 1 ? 2 : 0);
        }
    }

    function formatLabel(value) {
        if (value == null || value === "") return "Not available";
        return String(value).replace(/_/g, " ");
    }

    function normalizePlan(value) {
        if (value == null || value === "") return "FREE";
        return String(value).replace(/\s+plan$/i, "").trim().toUpperCase();
    }

    function planLabel(plan) {
        return formatLabel(normalizePlan(plan)).replace(/\b\w/g, function (char) {
            return char.toUpperCase();
        });
    }

    function finiteLimit(value) {
        if (value == null || (typeof value === "string" && !value.trim())) return null;
        var number = Number(value);
        return Number.isFinite(number) && number >= 0 ? number : null;
    }

    function firstFiniteLimit(values) {
        for (var index = 0; index < values.length; index += 1) {
            var limit = finiteLimit(values[index]);
            if (limit !== null) return limit;
        }
        return null;
    }

    function isActiveApiKey(item) {
        return !!(item && item.active && !item.revoked_at);
    }

    function apiKeyRowRef(item, index) {
        if (item && item.id != null && item.id !== "") return "id:" + String(item.id);
        if (item && item.key_prefix) return "prefix:" + String(item.key_prefix);
        return "row:" + String(index || 0);
    }

    function clearSensitiveSessionState() {
        try {
            window.sessionStorage.removeItem(apiKeySecretStorageKey);
        } catch (err) {}
    }

    function looksLikeApiSecret(value) {
        var text = String(value || "").trim();
        return text.length >= 16 && !/\s/.test(text);
    }

    function extractApiKeySecret(source) {
        if (!source || typeof source !== "object") return "";
        if (source.api_key && typeof source.api_key === "object") {
            var nestedSecret = extractApiKeySecret(source.api_key);
            if (nestedSecret) return nestedSecret;
        }
        var candidates = [
            source.api_key,
            source.plaintext_key,
            source.raw_key,
            source.secret,
            source.token,
            source.value,
            source.key
        ];
        for (var index = 0; index < candidates.length; index += 1) {
            if (looksLikeApiSecret(candidates[index])) return String(candidates[index]).trim();
        }
        return "";
    }

    async function copyText(text) {
        if (!looksLikeApiSecret(text)) throw new Error("No API key value is available to copy.");
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return;
        }
        var textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        try {
            document.execCommand("copy");
        } finally {
            textarea.remove();
        }
    }

    function billingStatusLabel(billing) {
        var sub = billing && billing.subscription;
        return sub && sub.status ? sub.status.replace(/_/g, " ") : "Not connected";
    }

    function redirectToLogin() {
        if (loginRedirectStarted) return;
        loginRedirectStarted = true;
        var next = (window.location.pathname || "../pages/app/") + window.location.search;
        var loginUrl = new URL("../pages/auth/signin", window.location.href);
        loginUrl.searchParams.set("next", next);
        writePageArrivalState(loginUrl);
        showAppTransition();
        window.location.replace(loginUrl.href);
    }

    async function requestJson(path, options) {
        var headers = Object.assign({ "Accept": "application/json" }, (options && options.headers) || {});
        var requestOptions = Object.assign({}, options || {});
        requestOptions.credentials = "include";
        requestOptions.headers = headers;
        var response = await fetch(API_BASE + path, requestOptions);
        var result = await response.json().catch(function () { return {}; });
        if (response.status === 401) {
            redirectToLogin();
            throw new Error("Session required.");
        }
        if (!response.ok || result.ok === false) {
            var detail = result.detail || result.error || "The request could not be completed.";
            if (detail && typeof detail === "object") {
                detail = detail.message || detail.error || JSON.stringify(detail);
            }
            var error = new Error(String(detail));
            error.status = response.status;
            error.payload = result;
            throw error;
        }
        return result;
    }

    async function requirePortalAccess() {
        try {
            var result = await requestJson("../v1/auth/me");
            portalSession = result || {};
            var tenant = result && result.tenant;
            if (!tenant || String(tenant.status || "").toLowerCase() !== "active") {
                redirectToLogin();
                return false;
            }
            return true;
        } catch (err) {
            redirectToLogin();
            return false;
        }
    }

    function line(width) {
        return '<span class="loading-line" style="width:' + width + '%"></span>';
    }

    function renderMetricSkeleton(count) {
        var grid = $(".metric-grid");
        if (!grid) return;
        var existingCards = $all(".metric-card", grid);
        if (existingCards.length) {
            existingCards.forEach(function (card) {
                card.classList.add("is-loading");
            });
            return;
        }
        grid.innerHTML = Array.from({ length: count || 4 }).map(function (_, idx) {
            return '<article class="metric-card is-loading" aria-hidden="true">' +
                line(idx % 2 ? 42 : 54) + line(idx % 3 ? 35 : 48) + line(68) +
                "</article>";
        }).join("");
    }

    function renderTableSkeleton(selector, columns, rows) {
        var body = $(selector);
        if (!body) return;
        body.innerHTML = Array.from({ length: rows || 4 }).map(function (_, rowIndex) {
            var cells = Array.from({ length: columns || 4 }).map(function (_, colIndex) {
                var width = 38 + ((rowIndex + colIndex) % 4) * 13;
                return "<td>" + line(width) + "</td>";
            }).join("");
            return '<tr class="is-loading" aria-hidden="true">' + cells + "</tr>";
        }).join("");
    }

    function clearMetricLoading() {
        $all(".metric-card.is-loading").forEach(function (card) {
            card.classList.remove("is-loading");
        });
    }

    function setPanelLoading(selector, loading) {
        $all(selector).forEach(function (el) {
            el.classList.toggle("is-loading", !!loading);
        });
    }

    function updateUsageProgress(progressSelector, fillSelector, percentSelector, summarySelector, total, limit) {
        var progress = $(progressSelector);
        var fill = $(fillSelector);
        var percentLabel = $(percentSelector);
        var summary = $(summarySelector);
        var percentage = limit && isFinite(limit) ? Math.min(100, Math.max(0, (total / limit) * 100)) : 0;
        var rounded = Math.round(percentage);
        if (progress) progress.setAttribute("aria-valuenow", String(rounded));
        if (fill) fill.style.width = rounded + "%";
        if (percentLabel) percentLabel.textContent = limit ? rounded + "% used" : "Custom limit";
        if (summary) summary.textContent = limit
            ? formatNumber(total) + " of " + formatNumber(limit) + " credits used · " + formatNumber(Math.max(limit - total, 0)) + " remaining"
            : formatNumber(total) + " credits used in the current billing period";
    }
    function renderUsageRows(items) {
        var body = $("[data-usage-rows]");
        var empty = $("[data-empty-usage]");
        if (!body) return;
        var rows = Array.isArray(items) ? items : [];
        body.innerHTML = rows.map(function (item) {
            return [
                "<tr>",
                "<td>" + escapeHtml(formatDate(item.created_at)) + "</td>",
                "<td>" + escapeHtml(item.event_type || "analysis") + "</td>",
                "<td>" + escapeHtml(formatNumber(item.quantity || 0)) + "</td>",
                "<td>" + escapeHtml(item.model_profile || "smtpRS") + "</td>",
                "</tr>"
            ].join("");
        }).join("");
        if (empty) empty.hidden = rows.length > 0;
    }

    function renderDashboard(data) {
        var tenant = data.tenant || {};
        var user = data.user || {};
        var usage = data.usage || {};
        var apiKeys = data.api_keys || {};
        var billing = data.billing || {};
        var billingControls = billing.controls || {};
        setText("[data-user-name]", user.name || user.email);
        setText("[data-user-email]", user.email);
        setText("[data-tenant-name]", tenant.name);
        setText("[data-plan]", (tenant.plan || "FREE") + " plan");
        setText("[data-api-key-count]", apiKeys.active_count || 0);
        setText("[data-usage]", formatNumber(usage.month_to_date || 0));
        setText("[data-usage-limit]", usage.monthly_limit == null ? "Custom" : formatNumber(usage.monthly_limit));
        setText(
            "[data-limit]",
            usage.monthly_limit
                ? "of " + formatNumber(usage.monthly_limit) + " credits this billing period"
                : "Current billing period"
        );
        setText("[data-billing-status]", billingControls.headline || billingStatusLabel(billing));
        setText("[data-billing-note]", billingControls.state ? "Current billing state" : (billing.subscription ? "Subscription status" : "No Stripe subscription"));
        setText("[data-access-status]", formatLabel(tenant.status || user.status || "active"));
        renderUsageRows((usage.recent || []).slice(0, 5));
        updateUsageProgress(
            "[data-dashboard-usage-progress]",
            "[data-dashboard-usage-progress-fill]",
            "[data-dashboard-usage-percent]",
            "[data-dashboard-usage-summary]",
            Number(usage.month_to_date || 0),
            usage.monthly_limit == null ? null : Number(usage.monthly_limit)
        );
        var previewRow = $("[data-dashboard-large-preview]");
        var previews = data.large_preview;
        if (previewRow) {
            previewRow.hidden = !previews;
            if (previews) {
                setText("[data-dashboard-large-remaining]", previews.remaining + " of " + previews.limit + " Large previews remaining");
                var reset = new Date(previews.reset_at).toLocaleDateString(undefined, {
                    year: "numeric", month: "short", day: "numeric", timeZone: "UTC"
                });
                setText("[data-dashboard-large-reset]", "· Resets " + reset + " (UTC) ·");
            }
        }
        clearMetricLoading();
        setPanelLoading(".app-mini-stat", false);
    }

    async function initDashboard() {
        if (!$("[data-app-dashboard]")) return;
        setStatus("Loading account.", "loading");
        renderMetricSkeleton(4);
        setPanelLoading(".app-mini-stat", true);
        renderTableSkeleton("[data-usage-rows]", 4, 4);
        try {
            var data = await requestJson("../v1/app/summary");
            renderDashboard(data);
            setStatus("", "success");
        } catch (err) {
            clearMetricLoading();
            setPanelLoading(".app-mini-stat", false);
            setText("[data-user-name]", "Account unavailable");
            setText("[data-tenant-name]", "Workspace unavailable");
            setText("[data-plan]", "Not available");
            setText("[data-billing-status]", "Not available");
            setText("[data-billing-note]", "Billing unavailable");
            setText("[data-access-status]", "Not available");
            renderUsageRows([]);
            setStatus(err.message || "Dashboard unavailable.", "error");
        } finally {
            hideAppTransition();
        }
    }

    function renderUsageEventPage() {
        var filtered = usageEventsState.items.filter(function (item) {
            return usageEventsState.profile === "all" || String(item.model_profile || "smtpRS") === usageEventsState.profile;
        });
        var totalPages = Math.max(1, Math.ceil(filtered.length / usageEventsState.pageSize));
        usageEventsState.page = Math.min(Math.max(usageEventsState.page, 1), totalPages);
        var start = (usageEventsState.page - 1) * usageEventsState.pageSize;
        renderUsageRows(filtered.slice(start, start + usageEventsState.pageSize));
        var pagination = $("[data-usage-pagination]");
        var summary = $("[data-usage-page-summary]");
        var previous = $("[data-usage-prev]");
        var next = $("[data-usage-next]");
        if (pagination) pagination.hidden = filtered.length <= usageEventsState.pageSize;
        if (summary) summary.textContent = filtered.length ? "Showing " + (start + 1) + "–" + Math.min(start + usageEventsState.pageSize, filtered.length) + " of " + filtered.length + " events" : "No events match this filter.";
        if (previous) previous.disabled = usageEventsState.page <= 1;
        if (next) next.disabled = usageEventsState.page >= totalPages;
    }

    function initUsageEventControls(items) {
        usageEventsState.items = Array.isArray(items) ? items : [];
        usageEventsState.page = 1;
        var filter = $("[data-usage-profile-filter]");
        if (filter) {
            var profiles = usageEventsState.items.map(function (item) { return String(item.model_profile || "smtpRS"); })
                .filter(function (value, index, values) { return values.indexOf(value) === index; }).sort();
            filter.innerHTML = '<option value="all">All profiles</option>' + profiles.map(function (profile) {
                return '<option value="' + escapeHtml(profile) + '">' + escapeHtml(profile) + '</option>';
            }).join("");
            if (!filter.dataset.bound) {
                filter.dataset.bound = "true";
                filter.addEventListener("change", function () { usageEventsState.profile = filter.value; usageEventsState.page = 1; renderUsageEventPage(); });
            }
        }
        var previous = $("[data-usage-prev]");
        var next = $("[data-usage-next]");
        if (previous && !previous.dataset.bound) { previous.dataset.bound = "true"; previous.addEventListener("click", function () { usageEventsState.page -= 1; renderUsageEventPage(); }); }
        if (next && !next.dataset.bound) { next.dataset.bound = "true"; next.addEventListener("click", function () { usageEventsState.page += 1; renderUsageEventPage(); }); }
        renderUsageEventPage();
    }
    function renderProfileRows(items) {
        var body = $("[data-profile-usage-rows]");
        var empty = $("[data-empty-profile-usage]");
        if (!body) return;
        var rows = Array.isArray(items) ? items : [];
        body.innerHTML = rows.map(function (item) {
            return [
                "<tr>",
                "<td>" + escapeHtml(item.model_profile || "unknown") + "</td>",
                "<td>" + escapeHtml(formatNumber(item.credits || 0)) + "</td>",
                "<td>" + escapeHtml(formatNumber(item.events || 0)) + "</td>",
                "</tr>"
            ].join("");
        }).join("");
        if (empty) empty.hidden = rows.length > 0;
    }

    async function initUsagePage() {
        if (!$("[data-usage-page]")) return;
        setStatus("Loading usage.", "loading");
        renderMetricSkeleton(4);
        renderTableSkeleton("[data-profile-usage-rows]", 3, 4);
        renderTableSkeleton("[data-usage-rows]", 4, 4);
        try {
            var data = await requestJson("../v1/app/usage");
            var usage = data.usage || {};
            var total = Number(usage.month_to_date || 0);
            var limit = usage.monthly_limit == null ? null : Number(usage.monthly_limit);
            setText("[data-usage-total]", formatNumber(total));
            setText("[data-usage-limit]", limit == null ? "Custom" : formatNumber(limit));
            setText("[data-usage-remaining]", limit == null ? "Custom" : formatNumber(Math.max(limit - total, 0)));
            setText("[data-usage-events]", formatNumber((usage.recent || []).length));
            renderProfileRows(usage.by_profile);
            initUsageEventControls(usage.recent);
            updateUsageProgress("[data-usage-progress]", "[data-usage-progress-fill]", "[data-usage-percent]", "[data-usage-progress-summary]", total, limit);
            clearMetricLoading();
            setStatus("", "success");
        } catch (err) {
            clearMetricLoading();
            renderProfileRows([]);
            renderUsageRows([]);
            setStatus(err.message || "Usage unavailable.", "error");
        } finally {
            hideAppTransition();
        }
    }

    function apiKeyLimitFromData(data, plan) {
        var tenant = (data && (data.tenant || data.workspace || data.account)) || {};
        var limits = (data && (data.limits || data.entitlements)) || {};
        var explicitLimit = firstFiniteLimit([
            data && data.api_key_limit,
            data && data.active_api_key_limit,
            data && data.key_limit,
            data && data.max_api_keys,
            limits.api_keys,
            limits.active_api_keys,
            limits.max_api_keys,
            tenant.api_key_limit,
            tenant.active_api_key_limit,
            tenant.max_api_keys
        ]);
        if (explicitLimit !== null) return explicitLimit;
        return apiKeyPlanLimits[normalizePlan(plan)] == null ? null : apiKeyPlanLimits[normalizePlan(plan)];
    }

    function apiKeyPlanFromData(data, rows) {
        var tenant = (data && (data.tenant || data.workspace || data.account)) || {};
        var firstKey = rows && rows[0] ? rows[0] : {};
        return normalizePlan(
            (data && (data.plan || data.tier || data.current_plan)) ||
            tenant.plan ||
            tenant.tier ||
            firstKey.tier ||
            firstKey.plan ||
            "FREE"
        );
    }

    function apiKeyCreateReason(data, plan, activeCount, limit, disabledByPlan) {
        if (data && data.billing_required) {
            return "Complete billing for the " + planLabel(plan) + " plan before creating an API key.";
        }
        var detail = data && (
            data.create_disabled_reason ||
            data.api_key_create_reason ||
            data.reason ||
            data.detail
        );
        if (detail && typeof detail === "object") {
            detail = detail.message || detail.error || "";
        }
        if (detail) return String(detail);
        if (disabledByPlan) {
            return "You are out of active API keys for the " + planLabel(plan) +
                " plan (" + activeCount + " of " + limit + "). Revoke an existing key or upgrade before creating another.";
        }
        return "API key creation is not available for this workspace.";
    }

    function updateApiKeyCreateState(data) {
        var rows = Array.isArray(data && data.items) ? data.items : [];
        var activeCount = rows.filter(isActiveApiKey).length;
        var plan = apiKeyPlanFromData(data || {}, rows);
        var limit = apiKeyLimitFromData(data || {}, plan);
        var serverCanCreate = !(
            data &&
            (data.can_create === false ||
                data.can_create_api_key === false ||
                data.can_create_api_keys === false)
        );
        var disabledByPlan = limit !== null && activeCount >= limit;
        var disabled = disabledByPlan || !serverCanCreate;
        var limitText = limit === null ? "Custom allowance" : activeCount + " active of " + limit + " allowed";
        var noteText = planLabel(plan) + " plan";
        var message = disabled ? apiKeyCreateReason(data || {}, plan, activeCount, limit, disabledByPlan) : "";
        var messageEl = $("[data-api-key-limit-message]");

        apiKeyCreateState = { disabled: disabled, message: message };
        setText("[data-api-key-plan-limit]", limitText);
        setText("[data-api-key-plan-note]", noteText);
        if (messageEl) {
            messageEl.textContent = message;
            messageEl.hidden = !message;
        }
        var form = $("[data-create-api-key]");
        if (form) form.classList.toggle("is-plan-limited", disabled);
        syncApiKeyCreateButton(false);
    }

    function syncApiKeyCreateButton(submitting) {
        var button = $("[data-create-api-key-button]");
        if (!button) return;
        button.disabled = !!submitting || !!apiKeyCreateState.disabled;
        button.classList.toggle("is-disabled", !!apiKeyCreateState.disabled);
        button.title = apiKeyCreateState.disabled ? apiKeyCreateState.message : "";
    }

    function applyApiKeysData(data) {
        renderApiKeyRows(data && data.items);
        updateApiKeyCreateState(data || {});
    }

    function renderApiKeyRows(items) {
        var body = $("[data-api-key-rows]");
        var empty = $("[data-empty-keys]");
        if (!body) return;
        if (Array.isArray(items)) apiKeyItems = items;
        var rows = apiKeyItems.filter(function (item) {
            if (apiKeyFilter === "all") return true;
            return apiKeyFilter === "active" ? isActiveApiKey(item) : !isActiveApiKey(item);
        });
        apiKeyRowsByRef = {};
        body.innerHTML = rows.map(function (item, index) {
            var active = isActiveApiKey(item);
            var ref = apiKeyRowRef(item, index);
            var actions = [
                '<button class="table-action" type="button" data-edit-key="' + escapeHtml(item.id) +
                    '" data-key-ref="' + escapeHtml(ref) + '">Edit</button>'
            ];
            if (active) {
                actions.push('<button class="table-action" type="button" data-revoke-key="' + escapeHtml(item.id) + '">Revoke</button>');
            }
            apiKeyRowsByRef[ref] = item;
            return [
                "<tr>",
                "<td>" + escapeHtml(item.name || "API key") + "</td>",
                "<td><code>" + escapeHtml(item.key_prefix || "") + "</code></td>",
                "<td>" + escapeHtml(item.tier || "BASIC") + "</td>",
                '<td><span class="app-state-badge ' + (active ? "is-active" : "is-revoked") + '">' + (active ? "Active" : "Revoked") + "</span></td>",
                "<td>" + escapeHtml(formatDate(item.created_at)) + "</td>",
                '<td><div class="key-action-group">' + actions.join("") + "</div></td>",
                "</tr>"
            ].join("");
        }).join("");
        if (empty) {
            empty.textContent = apiKeyFilter === "active" ? "No active API keys are available for this workspace." : apiKeyFilter === "revoked" ? "No revoked API keys are available for this workspace." : "No API keys have been created for this workspace.";
            empty.hidden = rows.length > 0;
        }
    }

    function initApiKeyFilter() {
        var filter = $("[data-api-key-filter]");
        if (!filter) return;
        apiKeyFilter = filter.value || "active";
        filter.addEventListener("change", function () { apiKeyFilter = filter.value; renderApiKeyRows(); });
    }

    async function loadApiKeys() {
        renderTableSkeleton("[data-api-key-rows]", 6, 4);
        var data = await requestJson("../v1/app/api-keys");
        applyApiKeysData(data);
        setStatus("", "success");
        return data;
    }

    function initCreateApiKeyForm() {
        var form = $("[data-create-api-key]");
        if (!form) return;
        form.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (apiKeyCreateState.disabled) {
                setStatus(apiKeyCreateState.message || "API key creation is not available for this workspace.", "error");
                return;
            }
            if (!form.checkValidity()) {
                form.reportValidity();
                return;
            }
            syncApiKeyCreateButton(true);
            setStatus("Creating API key.", "loading");
            try {
                var data = new FormData(form);
                var result = await requestJson("../v1/app/api-keys", {
                    method: "POST",
                    headers: {
                        "Accept": "application/json",
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ name: String(data.get("name") || "").trim() || "Production key" })
                });
                var secret = extractApiKeySecret(result);
                var box = $("[data-new-api-key]");
                var value = $("[data-new-api-key-value]");
                if (box && value) {
                    value.textContent = secret || "";
                    box.hidden = !secret;
                }
                var refreshed = await requestJson("../v1/app/api-keys");
                applyApiKeysData(refreshed);
                setStatus(secret ? "API key created and ready to copy." : "API key created.", "success");
            } catch (err) {
                setStatus(err.message || "API key could not be created.", "error");
            } finally {
                syncApiKeyCreateButton(false);
            }
        });
    }

    function initApiKeyActions() {
        var renameModal = $("[data-api-key-rename-modal]");
        var renameForm = renameModal ? $("[data-api-key-rename-form]", renameModal) : null;
        var renameInput = renameModal ? $("[data-api-key-rename-input]", renameModal) : null;
        var renameSubmit = renameModal ? $("[data-api-key-rename-modal-confirm]", renameModal) : null;
        var renameCancelControls = renameModal ? $all("[data-api-key-rename-modal-cancel]", renameModal) : [];
        var renameLastFocusedElement = null;
        var renameKeyId = null;
        var revokeModal = $("[data-api-key-revoke-modal]");
        var revokeModalConfirm = revokeModal ? $("[data-api-key-revoke-modal-confirm]", revokeModal) : null;
        var revokeModalCancelControls = revokeModal ? $all("[data-api-key-revoke-modal-cancel]", revokeModal) : [];
        var revokeModalName = revokeModal ? $("[data-api-key-revoke-name]", revokeModal) : null;
        var revokeLastFocusedElement = null;

        function closeRenameDialog() {
            if (renameModal) renameModal.hidden = true;
            document.removeEventListener("keydown", handleRenameDialogKeydown);
            renameKeyId = null;
            if (renameLastFocusedElement && typeof renameLastFocusedElement.focus === "function") {
                renameLastFocusedElement.focus();
            }
            renameLastFocusedElement = null;
        }

        function handleRenameDialogKeydown(event) {
            if (event.key !== "Escape" || !renameModal || renameModal.hidden) return;
            event.preventDefault();
            closeRenameDialog();
        }

        function showRenameDialog(button) {
            if (!renameModal || !renameInput || !button) return;
            var ref = button.getAttribute("data-key-ref") || "";
            var item = apiKeyRowsByRef[ref] || {};
            renameKeyId = button.getAttribute("data-edit-key");
            if (!renameKeyId) return;
            renameInput.value = item.name || "API key";
            renameLastFocusedElement = document.activeElement;
            renameModal.hidden = false;
            document.addEventListener("keydown", handleRenameDialogKeydown);
            window.requestAnimationFrame(function () {
                renameInput.focus();
                renameInput.select();
            });
        }

        renameCancelControls.forEach(function (control) {
            control.addEventListener("click", closeRenameDialog);
        });

        if (renameForm) {
            renameForm.addEventListener("submit", async function (event) {
                event.preventDefault();
                if (!renameKeyId || !renameInput || !renameForm.checkValidity()) {
                    renameForm.reportValidity();
                    return;
                }
                var name = renameInput.value.trim();
                if (!name) {
                    renameInput.setCustomValidity("Enter a name for this API key.");
                    renameInput.reportValidity();
                    renameInput.setCustomValidity("");
                    return;
                }
                if (renameSubmit) renameSubmit.disabled = true;
                setStatus("Renaming API key.", "loading");
                try {
                    await requestJson("../v1/app/api-keys/" + encodeURIComponent(renameKeyId), {
                        method: "PATCH",
                        headers: {
                            "Accept": "application/json",
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({ name: name })
                    });
                    await loadApiKeys();
                    closeRenameDialog();
                    setStatus("API key renamed.", "success");
                } catch (err) {
                    setStatus(err.message || "API key could not be renamed.", "error");
                    renameInput.focus();
                } finally {
                    if (renameSubmit) renameSubmit.disabled = false;
                }
            });
        }

        function closeRevokeDialog(resolve, result) {
            if (revokeModal) revokeModal.hidden = true;
            document.removeEventListener("keydown", handleRevokeDialogKeydown);
            if (revokeLastFocusedElement && typeof revokeLastFocusedElement.focus === "function") {
                revokeLastFocusedElement.focus();
            }
            revokeLastFocusedElement = null;
            resolve(result);
        }

        function handleRevokeDialogKeydown(event) {
            if (event.key !== "Escape") return;
            var resolver = revokeModal && revokeModal._revokeDialogResolver;
            if (!resolver) return;
            event.preventDefault();
            revokeModal._revokeDialogResolver = null;
            closeRevokeDialog(resolver, false);
        }

        function showRevokeDialog(button) {
            return new Promise(function (resolve) {
                if (!revokeModal || !revokeModalConfirm) {
                    resolve(false);
                    return;
                }

                var row = button ? button.closest("tr") : null;
                var keyName = row && row.cells && row.cells[0] ? row.cells[0].textContent.trim() : "API key";
                if (revokeModalName) revokeModalName.textContent = keyName || "API key";
                revokeLastFocusedElement = document.activeElement;
                revokeModal.hidden = false;
                revokeModal._revokeDialogResolver = resolve;
                document.addEventListener("keydown", handleRevokeDialogKeydown);
                window.requestAnimationFrame(function () {
                    revokeModalConfirm.focus();
                });
            });
        }

        function resolveRevokeDialog(result) {
            if (!revokeModal || !revokeModal._revokeDialogResolver) return;
            var resolver = revokeModal._revokeDialogResolver;
            revokeModal._revokeDialogResolver = null;
            closeRevokeDialog(resolver, result);
        }

        if (revokeModalConfirm) {
            revokeModalConfirm.addEventListener("click", function () {
                resolveRevokeDialog(true);
            });
        }
        revokeModalCancelControls.forEach(function (control) {
            control.addEventListener("click", function () {
                resolveRevokeDialog(false);
            });
        });

        document.addEventListener("click", async function (event) {
            var newKeyButton = event.target.closest("[data-copy-new-api-key]");
            var editButton = event.target.closest("[data-edit-key]");
            var button = event.target.closest("[data-revoke-key]");
            if (newKeyButton) {
                var value = $("[data-new-api-key-value]");
                try {
                    await copyText(value ? value.textContent : "");
                    setStatus("API key copied.", "success");
                } catch (err) {
                    setStatus(err.message || "API key could not be copied.", "error");
                }
                return;
            }
            if (editButton) {
                showRenameDialog(editButton);
                return;
            }
            if (!button) return;
            var id = button.getAttribute("data-revoke-key");
            if (!id || !await showRevokeDialog(button)) {
                return;
            }
            button.disabled = true;
            setStatus("Revoking API key.", "loading");
            try {
                await requestJson("../v1/app/api-keys/" + encodeURIComponent(id) + "../revoke", { method: "POST" });
                await loadApiKeys();
                setStatus("API key revoked.", "success");
            } catch (err) {
                setStatus(err.message || "API key could not be revoked.", "error");
                button.disabled = false;
            }
        });
    }

    async function initApiKeysPage() {
        if (!$("[data-api-keys-page]")) return;
        clearSensitiveSessionState();
        initCreateApiKeyForm();
        initApiKeyActions();
        initApiKeyFilter();
        setStatus("Loading API keys.", "loading");
        try {
            await loadApiKeys();
        } catch (err) {
            renderApiKeyRows([]);
            setStatus(err.message || "API keys unavailable.", "error");
        } finally {
            hideAppTransition();
        }
    }

    function showBillingMessage(message) {
        var box = $("[data-billing-message]");
        var value = $("[data-billing-message-value]");
        if (box && value) {
            value.textContent = message || "";
            box.hidden = !message;
        }
    }

    function billingControlReason(reason) {
        var messages = {
            plan_review_required: "This plan requires approval before checkout.",
            subscription_managed_in_portal: "Manage the existing subscription in Stripe before starting another checkout.",
            missing_customer: "A Stripe billing account is created when checkout starts."
        };
        return messages[reason] || "";
    }

    function renderCreditGrants(items) {
        var body = $("[data-credit-grant-rows]");
        var empty = $("[data-empty-credit-grants]");
        if (!body) return;
        var rows = Array.isArray(items) ? items : [];
        body.innerHTML = rows.map(function (item) {
            return [
                "<tr>",
                "<td>" + escapeHtml(formatDate(item.created_at)) + "</td>",
                "<td>" + escapeHtml(formatLabel(item.source || "credit")) + "</td>",
                "<td>" + escapeHtml(formatNumber(item.credits || 0)) + "</td>",
                "<td>" + escapeHtml(formatLabel(item.status || "active")) + "</td>",
                "<td>" + escapeHtml(formatDate(item.expires_at)) + "</td>",
                "</tr>"
            ].join("");
        }).join("");
        if (empty) empty.hidden = rows.length > 0;
    }

    function renderCreditPacks(data) {
        var section = $("[data-credit-pack-section]");
        var list = $("[data-credit-pack-list]");
        if (!section || !list) return;
        var billing = data.billing || {};
        var controls = billing.controls || {};
        var packs = Array.isArray(data.credit_packs) ? data.credit_packs : [];
        var eligible = controls.state === "active" || controls.state === "canceling";
        section.hidden = !eligible || packs.length === 0;
        if (section.hidden) return;

        var credits = data.credits || {};
        setText("[data-credit-base]", credits.base_limit == null ? "Custom" : formatNumber(credits.base_limit));
        setText("[data-credit-purchased]", formatNumber(credits.purchased_credits || 0));
        setText("[data-credit-effective]", credits.effective_limit == null ? "Custom" : formatNumber(credits.effective_limit));
        setText("[data-credit-remaining]", credits.remaining == null ? "Custom" : formatNumber(credits.remaining));
        setText(
            "[data-credit-period-end]",
            credits.period && credits.period.end ? "Expires " + formatDate(credits.period.end) : "Current period"
        );

        list.innerHTML = packs.map(function (pack) {
            return [
                '<article class="credit-pack-row">',
                '<div class="credit-pack-copy">',
                "<strong>" + escapeHtml(pack.name) + "</strong>",
                "<span>" + escapeHtml(formatNumber(pack.credits)) + " credits</span>",
                "<p>" + escapeHtml(pack.description) + "</p>",
                "</div>",
                '<div class="credit-pack-action">',
                "<strong>" + escapeHtml(formatCurrencyMinor(pack.amount_cents, pack.currency)) + "</strong>",
                '<button class="btn btn-primary" type="button" data-credit-pack="' + escapeHtml(pack.code) + '">',
                '<i class="fa-solid fa-circle-plus" aria-hidden="true"></i><span>Buy credits</span>',
                "</button>",
                "</div>",
                "</article>"
            ].join("");
        }).join("");
        renderCreditGrants(data.credit_grants || []);
    }

    function renderBillingOffers(data) {
        var available = Array.isArray(data.offers) ? data.offers : [];
        var currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
        var requestedOffer = "";
        try {
            requestedOffer = sessionStorage.getItem("paravane-pricing-offer") || "";
        } catch (err) {
            // Checkout choices are available even when browser storage is disabled.
        }

        document.querySelectorAll("[data-billing-plan]").forEach(function (card) {
            var plan = card.dataset.billingPlan;
            var offers = available.filter(function (offer) { return offer.plan === plan && !offer.requires_quote; });
            var legacy = (data.plans || {})[plan];
            var control = card.querySelector("[data-billing-offer-control]");
            var select = card.querySelector("[data-billing-offer]");
            var button = card.querySelector("[data-checkout-plan]");
            var price = card.querySelector("[data-billing-plan-price]");
            var credits = card.querySelector("[data-billing-plan-credits]");

            function showOffer(offer) {
                button.dataset.checkoutOffer = offer.code;
                price.textContent = currency.format(offer.amount_cents / 100) + (offer.billing_interval === "year" ? " / year" : " / month");
                credits.textContent = formatNumber(offer.monthly_credits) + " included credits per month.";
            }

            if (select) {
                var previous = select.value;
                var preferred = offers.find(function (offer) { return offer.code === requestedOffer; });
                select.replaceChildren();
                offers.forEach(function (offer) {
                    var period = offer.billing_interval === "year" ? "year" : "month";
                    var label = formatNumber(offer.monthly_credits) + " credits/mo | " + currency.format(offer.amount_cents / 100) + "/" + period;
                    select.add(new Option(label, offer.code));
                });
                if (preferred) {
                    select.value = preferred.code;
                    try { sessionStorage.removeItem("paravane-pricing-offer"); } catch (err) {}
                } else if (offers.some(function (offer) { return offer.code === previous; })) {
                    select.value = previous;
                }
                select.onchange = function () { showOffer(offers[select.selectedIndex]); };
                control.hidden = offers.length < 2;
            }
            if (offers.length) {
                showOffer(offers[select ? select.selectedIndex : 0]);
            } else if (legacy) {
                button.dataset.checkoutOffer = "";
                price.textContent = currency.format(legacy.monthly_price_usd) + " / month";
                credits.textContent = formatNumber(legacy.monthly_credits) + " included credits per month.";
            }
        });
    }

    function renderBilling(data) {
        var tenant = data.tenant || {};
        var billing = data.billing || {};
        var sub = billing.subscription || null;
        var controls = billing.controls || {};
        setText("[data-current-plan]", tenant.plan || "FREE");
        setText("[data-subscription-status]", controls.headline || (sub ? billingStatusLabel(billing) : "No Stripe subscription"));
        setText("[data-period-end]", sub && sub.current_period_end ? formatDate(sub.current_period_end) : "Not available");
        setOptionalText("[data-cancel-status]", sub && sub.cancel_at_period_end ? "Cancels at period end" : "");
        showBillingMessage(controls.message || "");
        renderBillingOffers(data);
        document.querySelectorAll("[data-checkout-plan]").forEach(function (button) {
            var plan = button.getAttribute("data-checkout-plan");
            var control = (controls.plans || {})[plan];
            if (control) {
                button.disabled = !control.enabled;
                button.textContent = control.label;
                button.title = billingControlReason(control.reason);
            } else {
                var reviewed = plan === "SCALE" || plan === "BUSINESS";
                if (!button.dataset.defaultLabel) button.dataset.defaultLabel = button.textContent;
                button.disabled = reviewed && tenant.plan !== plan;
                button.textContent = button.disabled ? "Review required" : button.dataset.defaultLabel;
                button.title = button.disabled ? "This plan requires approval before checkout." : "";
            }
        });
        var portalButton = $("[data-open-billing-portal]");
        var portalControl = controls.portal || null;
        if (portalButton && portalControl) {
            portalButton.disabled = !portalControl.enabled;
            portalButton.textContent = portalControl.label;
            portalButton.title = billingControlReason(portalControl.reason);
        }
        renderCreditPacks(data);
        setPanelLoading(".billing-summary-card", false);
    }

    async function initBillingPage() {
        if (!$("[data-billing-page]")) return;
        setStatus("Loading billing.", "loading");
        setPanelLoading(".billing-summary-card", true);
        async function loadBilling() {
            var data = await requestJson("../v1/billing/status");
            renderBilling(data);
            return data;
        }

        try {
            await loadBilling();
            setStatus("", "success");
        } catch (err) {
            setPanelLoading(".billing-summary-card", false);
            setText("[data-current-plan]", "Not available");
            setText("[data-subscription-status]", "Billing unavailable");
            setText("[data-period-end]", "Not available");
            setOptionalText("[data-cancel-status]", "");
            setStatus(err.message || "Billing unavailable.", "error");
        } finally {
            hideAppTransition();
        }

        document.querySelectorAll("[data-checkout-plan]").forEach(function (button) {
            button.addEventListener("click", async function () {
                var plan = button.getAttribute("data-checkout-plan");
                var selection = { plan: plan };
                if (button.dataset.checkoutOffer) selection.offer = button.dataset.checkoutOffer;
                button.disabled = true;
                setStatus("Opening Stripe Checkout.", "loading");
                try {
                    var result = await requestJson("../v1/billing/checkout", {
                        method: "POST",
                        headers: {
                            "Accept": "application/json",
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify(selection)
                    });
                    if (!result.url) throw new Error("Stripe did not return a checkout URL.");
                    window.location.href = result.url;
                } catch (err) {
                    setStatus(err.message || "Checkout could not be started.", "error");
                    showBillingMessage(err.message || "Checkout could not be started.");
                    button.disabled = false;
                }
            });
        });

        document.addEventListener("click", async function (event) {
            var button = event.target.closest("[data-credit-pack]");
            if (!button) return;
            button.disabled = true;
            setStatus("Opening secure credit checkout.", "loading");
            try {
                var result = await requestJson("../v1/billing/credit-packs/checkout", {
                    method: "POST",
                    headers: {
                        "Accept": "application/json",
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ pack_code: button.getAttribute("data-credit-pack") })
                });
                if (!result.url) throw new Error("Stripe did not return a checkout URL.");
                window.location.href = result.url;
            } catch (err) {
                setStatus(err.message || "Credit checkout could not be started.", "error");
                showBillingMessage(err.message || "Credit checkout could not be started.");
                button.disabled = false;
            }
        });

        var portalButton = $("[data-open-billing-portal]");
        if (portalButton) {
            portalButton.addEventListener("click", async function () {
                portalButton.disabled = true;
                setStatus("Opening Stripe billing portal.", "loading");
                try {
                    var result = await requestJson("../v1/billing/portal", { method: "POST" });
                    if (!result.url) throw new Error("Stripe did not return a portal URL.");
                    window.location.href = result.url;
                } catch (err) {
                    setStatus(err.message || "Billing portal could not be opened.", "error");
                    showBillingMessage(err.message || "Billing portal could not be opened.");
                    portalButton.disabled = false;
                }
            });
        }

        var returnState = new URLSearchParams(window.location.search).get("credit_pack");
        if (returnState === "success") {
            setStatus("Payment received. Confirming the new credit balance.", "loading");
            window.setTimeout(async function () {
                try {
                    await loadBilling();
                    setStatus("Credit balance updated.", "success");
                } catch (err) {
                    setStatus("Payment received. The balance will update after Stripe confirmation.", "loading");
                }
            }, 1800);
        } else if (returnState === "canceled") {
            setStatus("Credit purchase canceled. No charge was made.", "success");
        }
    }

    function initAccountDeletion() {
        var form = $("[data-delete-account-form]");
        if (!form) return;

        var acknowledgement = $("[data-delete-account-ack]", form);
        var confirmation = $("[data-delete-account-confirm]", form);
        var button = $("[data-delete-account-button]", form);
        var message = $("[data-delete-account-message]", form);
        var modal = $("[data-account-delete-modal]");
        var modalPanel = modal ? $(".app-confirm-panel", modal) : null;
        var modalConfirm = modal ? $("[data-account-delete-modal-confirm]", modal) : null;
        var modalCancelControls = modal ? $all("[data-account-delete-modal-cancel]", modal) : [];
        var requiredText = "DELETE";
        var lastFocusedElement = null;

        function closeDeleteDialog(resolve, result) {
            if (modal) modal.hidden = true;
            document.removeEventListener("keydown", handleDeleteDialogKeydown);
            if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
                lastFocusedElement.focus();
            }
            lastFocusedElement = null;
            resolve(result);
        }

        function handleDeleteDialogKeydown(event) {
            if (event.key !== "Escape") return;
            var resolver = modal && modal._deleteDialogResolver;
            if (!resolver) return;
            event.preventDefault();
            modal._deleteDialogResolver = null;
            closeDeleteDialog(resolver, false);
        }

        function showDeleteDialog() {
            return new Promise(function (resolve) {
                if (!modal || !modalPanel || !modalConfirm) {
                    resolve(false);
                    return;
                }

                lastFocusedElement = document.activeElement;
                modal.hidden = false;
                modal._deleteDialogResolver = resolve;
                document.addEventListener("keydown", handleDeleteDialogKeydown);
                window.requestAnimationFrame(function () {
                    modalConfirm.focus();
                });
            });
        }

        function resolveDeleteDialog(result) {
            if (!modal || !modal._deleteDialogResolver) return;
            var resolver = modal._deleteDialogResolver;
            modal._deleteDialogResolver = null;
            closeDeleteDialog(resolver, result);
        }

        function showDeleteMessage(text, state) {
            if (!message) return;
            message.hidden = false;
            message.textContent = text;
            message.classList.remove("is-success", "is-error", "is-loading");
            if (state) message.classList.add("is-" + state);
        }

        function syncDeleteButton() {
            if (!button) return;
            var confirmed = confirmation && confirmation.value.trim().toUpperCase() === requiredText;
            var accepted = acknowledgement && acknowledgement.checked;
            button.disabled = !(confirmed && accepted);
        }

        if (acknowledgement) acknowledgement.addEventListener("change", syncDeleteButton);
        if (confirmation) confirmation.addEventListener("input", syncDeleteButton);
        if (modalConfirm) {
            modalConfirm.addEventListener("click", function () {
                resolveDeleteDialog(true);
            });
        }
        modalCancelControls.forEach(function (control) {
            control.addEventListener("click", function () {
                resolveDeleteDialog(false);
            });
        });
        syncDeleteButton();

        form.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (!button || button.disabled) return;
            if (!await showDeleteDialog()) return;

            button.disabled = true;
            form.classList.add("is-busy");
            setStatus("Checking billing and deleting account.", "loading");
            showDeleteMessage("Verifying billing and submitting account deletion.", "loading");

            try {
                await requestJson("../v1/app/account", {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ confirmation: requiredText })
                });
                clearSensitiveSessionState();
                try {
                    await requestJson("../v1/auth/logout", { method: "POST" });
                } catch (err) {}
                showAppTransition();
                var loginUrl = new URL("../pages/auth/signin?account=deleted", window.location.href);
                writePageArrivalState(loginUrl);
                window.location.href = loginUrl.href;
            } catch (err) {
                var fallback = err && err.status === 404
                    ? "Account deletion is not enabled on this API deployment yet. No account data was changed."
                    : "Account deletion could not be completed.";
                var text = (err && err.message) || fallback;
                if (err && err.status === 404) text = fallback;
                setStatus(text, "error");
                showDeleteMessage(text, "error");
                form.classList.remove("is-busy");
                syncDeleteButton();
            }
        });
    }

    function portalInitials() {
        var user = (portalSession && portalSession.user) || {};
        var source = String(user.name || user.email || "Account").trim();
        var parts = source.split(/\s+/).filter(Boolean);
        if (parts.length > 1) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
        return source.slice(0, 2).toUpperCase();
    }

    function initAccountMenu() {
        var logoutButton = $(".app-site-header [data-logout]");
        if (!logoutButton || logoutButton.closest(".app-account-menu")) return;
        var user = (portalSession && portalSession.user) || {};
        var menu = document.createElement("div");
        menu.className = "app-account-menu";
        menu.innerHTML = [
            '<button class="app-account-trigger" type="button" aria-label="Open account menu" aria-haspopup="menu" aria-expanded="false"><span class="app-account-avatar" aria-hidden="true">' + escapeHtml(portalInitials()) + '</span><span class="app-account-label">Account</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>',
            '<div class="app-account-panel" role="menu" hidden><div class="app-account-identity"><strong>' + escapeHtml(user.name || "Customer account") + '</strong><small>' + escapeHtml(user.email || "") + '</small></div><a href="../pages/app/" role="menuitem"><i class="fa-solid fa-gauge-high" aria-hidden="true"></i><span>Dashboard</span></a><a href="../pages/app/settings" role="menuitem"><i class="fa-solid fa-gear" aria-hidden="true"></i><span>Account settings</span></a><a href="../pages/contact/" role="menuitem"><i class="fa-regular fa-circle-question" aria-hidden="true"></i><span>Support</span></a></div>'
        ].join("");
        logoutButton.parentNode.insertBefore(menu, logoutButton);
        var panel = $(".app-account-panel", menu);
        var trigger = $(".app-account-trigger", menu);
        logoutButton.className = "app-account-menu-action";
        logoutButton.innerHTML = '<i class="fa-solid fa-arrow-right-from-bracket" aria-hidden="true"></i><span>Logout</span>';
        logoutButton.setAttribute("role", "menuitem");
        panel.appendChild(logoutButton);
        function closeMenu() { panel.hidden = true; trigger.setAttribute("aria-expanded", "false"); menu.classList.remove("is-open"); }
        trigger.addEventListener("click", function () { var open = panel.hidden; closeMenu(); if (open) { panel.hidden = false; trigger.setAttribute("aria-expanded", "true"); menu.classList.add("is-open"); } });
        document.addEventListener("click", function (event) { if (!menu.contains(event.target)) closeMenu(); });
        document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !panel.hidden) { closeMenu(); trigger.focus(); } });
    }

    function initMobileAccountNav() {
        var sidebar = $(".app-sidebar");
        var active = sidebar ? $(".app-nav-link.active", sidebar) : null;
        if (!sidebar || !active || $("[data-app-sidebar-toggle]", sidebar)) return;
        var button = document.createElement("button");
        button.type = "button";
        button.className = "app-sidebar-mobile-toggle";
        button.setAttribute("data-app-sidebar-toggle", "");
        button.setAttribute("aria-expanded", "false");
        button.innerHTML = '<span><small>Account</small><strong>' + escapeHtml(active.textContent.trim()) + '</strong></span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
        sidebar.insertBefore(button, sidebar.firstChild);
        button.addEventListener("click", function () { var open = sidebar.classList.toggle("is-open"); button.setAttribute("aria-expanded", String(open)); });
    }

    function setSettingsMessage(target, message, state) {
        if (!target) return;
        target.textContent = message || "";
        target.classList.remove("is-success", "is-error", "is-loading");
        if (state && message) target.classList.add("is-" + state);
    }

    function setSettingsBusy(form, button, busy, busyLabel) {
        if (!form || !button) return;
        form.classList.toggle("is-busy", !!busy);
        button.setAttribute("aria-busy", busy ? "true" : "false");
        if (!button.dataset.idleHtml) button.dataset.idleHtml = button.innerHTML;
        button.innerHTML = busy
            ? '<span class="app-settings-button-spinner" aria-hidden="true"></span><span>' + escapeHtml(busyLabel || "Saving") + '</span>'
            : button.dataset.idleHtml;
        if (busy) button.disabled = true;
    }

    function setSettingsStateBadge(target, status) {
        if (!target) return;
        var normalized = String(status || "active").toLowerCase();
        target.textContent = formatLabel(status || "active");
        target.classList.toggle("is-active", normalized === "active");
        target.classList.toggle("is-revoked", normalized !== "active");
    }

    function refreshAccountIdentityUi() {
        var user = (portalSession && portalSession.user) || {};
        var identityName = user.name || "Customer account";
        $all(".app-account-avatar, [data-settings-avatar]").forEach(function (avatar) {
            avatar.textContent = portalInitials();
        });
        var menuIdentity = $(".app-account-identity strong");
        if (menuIdentity) menuIdentity.textContent = identityName;
        setText("[data-settings-overview-name]", identityName);
    }

    function accountUpdateUnavailableMessage(err) {
        if (err && (err.status === 404 || err.status === 405)) {
            return "Account editing is not enabled on this API deployment yet. The dashboard control is ready, but PATCH /v1/app/account must be enabled before this change can be saved.";
        }
        return (err && err.message) || "This account change could not be saved. Please try again.";
    }

    function initAccountSettings() {
        var page = $("[data-account-settings]");
        if (!page) return;

        var user = (portalSession && portalSession.user) || {};
        var tenant = (portalSession && portalSession.tenant) || {};
        var profileForm = $("[data-settings-profile-form]", page);
        var profileInput = $("[data-settings-name-input]", page);
        var profileButton = $("[data-settings-profile-save]", page);
        var profileMessage = $("[data-settings-profile-status]", page);
        var workspaceForm = $("[data-settings-workspace-form]", page);
        var workspaceInput = $("[data-settings-workspace-input]", page);
        var workspaceButton = $("[data-settings-workspace-save]", page);
        var workspaceMessage = $("[data-settings-workspace-message]", page);
        var passwordForm = $("[data-settings-password-form]", page);
        var passwordButton = $("[data-settings-password-button]", page);
        var passwordMessage = $("[data-settings-password-status]", page);
        var initialName = String(user.name || "").trim();
        var initialWorkspaceName = String(tenant.name || "").trim();

        function syncProfileButton() {
            if (!profileInput || !profileButton) return;
            var nextValue = profileInput.value.trim();
            profileButton.disabled = !nextValue || nextValue === initialName || profileForm.classList.contains("is-busy");
        }

        function syncWorkspaceButton() {
            if (!workspaceInput || !workspaceButton) return;
            var nextValue = workspaceInput.value.trim();
            workspaceButton.disabled = !nextValue || nextValue === initialWorkspaceName || workspaceForm.classList.contains("is-busy");
        }

        if (profileInput) {
            profileInput.value = initialName;
            profileInput.placeholder = initialName ? "Full name" : "Add your name";
        }
        if (workspaceInput) workspaceInput.value = initialWorkspaceName;
        setText("[data-settings-user-email]", user.email, page);
        setText("[data-settings-profile-email]", user.email, page);
        setText("[data-settings-password-email]", user.email, page);
        setText("[data-settings-overview-workspace]", tenant.name, page);
        setText("[data-settings-plan]", planLabel(tenant.plan || "FREE"), page);
        setText("[data-settings-workspace-plan]", planLabel(tenant.plan || "FREE"), page);
        setSettingsStateBadge($("[data-settings-user-status]", page), user.status || "active");
        setSettingsStateBadge($("[data-settings-tenant-status]", page), tenant.status || "active");
        setSettingsStateBadge($("[data-settings-workspace-status]", page), tenant.status || "active");
        refreshAccountIdentityUi();
        syncProfileButton();
        syncWorkspaceButton();

        if (profileInput) {
            profileInput.addEventListener("input", function () {
                setSettingsMessage(profileMessage, "", null);
                syncProfileButton();
            });
        }

        if (workspaceInput) {
            workspaceInput.addEventListener("input", function () {
                setSettingsMessage(workspaceMessage, "", null);
                syncWorkspaceButton();
            });
        }

        if (profileForm) {
            profileForm.addEventListener("submit", async function (event) {
                event.preventDefault();
                if (!profileForm.checkValidity()) {
                    profileForm.reportValidity();
                    return;
                }
                var name = profileInput.value.trim();
                if (!name || name === initialName) {
                    syncProfileButton();
                    return;
                }
                setSettingsMessage(profileMessage, "Saving your name...", "loading");
                setSettingsBusy(profileForm, profileButton, true, "Saving");
                try {
                    var result = await requestJson("../v1/app/account", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name: name })
                    });
                    portalSession.user = Object.assign({}, portalSession.user || {}, result.user || {}, { name: ((result.user && result.user.name) || result.name || name) });
                    initialName = String(portalSession.user.name || name).trim();
                    profileInput.value = initialName;
                    refreshAccountIdentityUi();
                    setSettingsMessage(profileMessage, "Name updated.", "success");
                    setStatus("Name updated.", "success");
                } catch (err) {
                    setSettingsMessage(profileMessage, accountUpdateUnavailableMessage(err), "error");
                    setStatus("Name was not updated.", "error");
                } finally {
                    setSettingsBusy(profileForm, profileButton, false);
                    syncProfileButton();
                }
            });
        }

        if (workspaceForm) {
            workspaceForm.addEventListener("submit", async function (event) {
                event.preventDefault();
                if (!workspaceForm.checkValidity()) {
                    workspaceForm.reportValidity();
                    return;
                }
                var workspaceName = workspaceInput.value.trim();
                if (!workspaceName || workspaceName === initialWorkspaceName) {
                    syncWorkspaceButton();
                    return;
                }
                setSettingsMessage(workspaceMessage, "Saving workspace name...", "loading");
                setSettingsBusy(workspaceForm, workspaceButton, true, "Saving");
                try {
                    var result = await requestJson("../v1/app/account", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ workspace_name: workspaceName })
                    });
                    portalSession.tenant = Object.assign({}, portalSession.tenant || {}, result.tenant || {}, { name: ((result.tenant && result.tenant.name) || result.workspace_name || workspaceName) });
                    initialWorkspaceName = String(portalSession.tenant.name || workspaceName).trim();
                    workspaceInput.value = initialWorkspaceName;
                    setText("[data-settings-overview-workspace]", initialWorkspaceName, page);
                    setSettingsMessage(workspaceMessage, "Workspace name updated.", "success");
                    setStatus("Workspace name updated.", "success");
                } catch (err) {
                    setSettingsMessage(workspaceMessage, accountUpdateUnavailableMessage(err), "error");
                    setStatus("Workspace name was not updated.", "error");
                } finally {
                    setSettingsBusy(workspaceForm, workspaceButton, false);
                    syncWorkspaceButton();
                }
            });
        }

        if (passwordForm && passwordButton) {
            passwordForm.addEventListener("submit", async function (event) {
                event.preventDefault();
                var email = String(((portalSession && portalSession.user) || {}).email || "").trim();
                if (!email) {
                    setSettingsMessage(passwordMessage, "Your account email is unavailable. Contact support to change your password.", "error");
                    return;
                }
                setSettingsMessage(passwordMessage, "Requesting a secure password-change link...", "loading");
                setSettingsBusy(passwordForm, passwordButton, true, "Sending");
                try {
                    await requestJson("../v1/auth/forgot-password", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email: email })
                    });
                    setSettingsMessage(passwordMessage, "Password-change link sent. Check your email to choose a new password.", "success");
                    setStatus("Password-change link sent.", "success");
                } catch (err) {
                    setSettingsMessage(passwordMessage, (err && err.message) || "A password-change link could not be sent. Please try again.", "error");
                    setStatus("Password-change request failed.", "error");
                } finally {
                    setSettingsBusy(passwordForm, passwordButton, false);
                    passwordButton.disabled = false;
                }
            });
        }

        setStatus("", "success");
        hideAppTransition();
    }
    function initLogout() {
        document.querySelectorAll("[data-logout]").forEach(function (button) {
            button.addEventListener("click", async function () {
                button.disabled = true;
                showAppTransition();
                try {
                    await requestJson("../v1/auth/logout", { method: "POST" });
                    clearSensitiveSessionState();
                } catch (err) {
                    hideAppTransition();
                    button.disabled = false;
                    setStatus(err.message || "Logout could not be completed. Please try again.", "error");
                    return;
                }
                var loginUrl = new URL("../pages/auth/signin", window.location.href);
                writePageArrivalState(loginUrl);
                window.location.replace(loginUrl.href);
            });
        });
    }

    async function initProtectedApp() {
        var protectedPage = $("[data-app-dashboard]") || $("[data-usage-page]") ||
            $("[data-api-keys-page]") || $("[data-billing-page]") || $("[data-account-settings]");
        if (!protectedPage) {
            hideAppTransition();
            return;
        }
        if (!await requirePortalAccess()) return;

        if (cameFromPlatform()) clearAppTransitionNow();
        initAccountMenu();
        initMobileAccountNav();
        initLogout();
        initAccountDeletion();
        initAccountSettings();
        initDashboard();
        initUsagePage();
        initApiKeysPage();
        initBillingPage();
    }

    startRouteLoaderAnimation();
    initAppTransitions();
    initProtectedApp();
})();
