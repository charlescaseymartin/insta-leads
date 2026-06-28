const reqXFBHeaders = new Set();
let startTab = {};
let popupTab = {};
let instagramTab = {};
let profiles = [];
let currentProfile = null;
let canceled = false;

function resetGlobals() {
  reqXFBHeaders.clear();
  profiles = [];
  currentProfile = null;
}

function createPopup(tab) {
  startTab = tab;

  if (Object.keys(popupTab).length === 0) {
    browser.windows
      .get(tab.windowId)
      .then((currentWin) => {
        browser.windows
          .create({
            url: browser.runtime.getURL("popup/index.html"),
            type: "popup",
            width: 400,
            height: 600,
            top: 80,
            left: currentWin.width - 420,
          })
          .then(({ tabs }) => (popupTab = tabs[0]));
      })
      .catch((err) => console.error(err));
  } else {
    browser.tabs.sendMessage(popupTab.id, { action: "reset" }).then(() => {
      browser.windows.remove(popupTab.windowId).then(() => {
        resetGlobals();
        popupTab = {};
      });
    });
  }
}

function getInstaTab(tabs) {
  let instaTabs = tabs.filter(({ url }) => {
    const hostname = new URL(url).hostname;
    if (hostname.includes("instagram.com")) return true;
    return false;
  });

  if (instaTabs.length > 0) {
    instagramTab = instaTabs[0];
    browser.tabs.update(instaTabs[0].id, { active: true });
  } else {
    let createdTab = browser.tabs.create({
      url: "https://instagram.com",
      active: true,
    });
    createdTab.then(
      (tab) => (instagramTab = tab),
      (err) => console.error(err),
    );
  }
}

function formatProfileData(rawProfile) {
  const {
    profile_url,
    bio_links,
    address_street,
    biography,
    category,
    city_name,
    external_url,
    follower_count,
    following_count,
    full_name,
    hd_profile_pic_url_info,
    media_count,
    zip,
    username,
  } = rawProfile;
  let profile_pic_url = hd_profile_pic_url_info.url;
  let bio_urls = bio_links.map(({ url }) => url).join(" || ");

  return {
    Status: "details",
    "Business Name": username ? username : "",
    "Contact Person": username ? username : "",
    Email: "",
    URL: profile_url ? profile_url : "",
    Estimate: "",
    "First Contact": "",
    "Last Contact": "",
    Username: username ? username : "",
    "Full Name": full_name ? full_name : "",
    "Profile Picture": profile_pic_url ? profile_pic_url : "",
    "Bio Links": bio_urls ? bio_urls : "",
    Biography: biography ? biography : "",
    Category: category ? category : "",
    "External Url": external_url ? external_url : "",
    "Post Count": media_count ? media_count : "",
    "Follower Count": follower_count ? follower_count : "",
    "Following Count": following_count ? following_count : "",
    "Address Street": address_street ? address_street : "",
    "City Name": city_name ? city_name : "",
    "Zip Code": zip ? zip : "",
  };
}

function convertProfilesToCSV(profiles) {
  const csvRows = [];
  const headers = Object.keys(profiles[0]);
  csvRows.push(headers.join(","));

  for (const row of profiles) {
    const values = headers.map((header) => {
      const escaped = ("" + row[header]).replace(/"/g, '\\"');
      return `"${escaped}"`;
    });
    csvRows.push(values.join(","));
  }

  return csvRows.join("\r\n");
}

function interceptHeaders(details) {
  if (details.tabId !== instagramTab.id) return;
  const xfbNameHeader = details.requestHeaders.find((h) => {
    if (
      h.name.toLowerCase() === "x-fb-friendly-name" &&
      h.value === "PolarisProfilePageContentQuery"
    ) {
      return true;
    }
    return false;
  });

  if (xfbNameHeader) reqXFBHeaders.add(details.requestId);
  browser.webRequest.onBeforeSendHeaders.removeListener(interceptHeaders);
}

function interceptGraphql(details) {
  if (!reqXFBHeaders.has(details.requestId)) return;
  console.log("Starting graphql interception");
  const filter = browser.webRequest.filterResponseData(details.requestId);
  const decoder = new TextDecoder("utf-8");
  let dataBuffer = "";

  filter.ondata = (event) => {
    dataBuffer += decoder.decode(event.data, {
      stream: true,
    });
    filter.write(event.data);
  };

  filter.onstop = () => {
    try {
      const response = JSON.parse(dataBuffer);
      if (response.data.user) {
        let rawProfile = {
          profile_url: currentProfile,
          ...response.data.user,
        };
        profiles.push(formatProfileData(rawProfile));
        console.log("Collected extracted profile data.");
      }
    } catch (e) {
      console.error("Failed to parse GraphQL response");
    }

    reqXFBHeaders.delete(details.requestId);
    filter.disconnect();
  };

  browser.webRequest.onHeadersReceived.removeListener(interceptGraphql);
}

function extractProfiles(profileLinks) {
  if (canceled) {
    resetGlobals();
    return;
  }

  if (profileLinks.length === 0) {
    if (profiles.length === 0) return;

    browser.tabs.sendMessage(popupTab.id, {
      action: "csv-download",
      data: convertProfilesToCSV(profiles),
    });

    profiles = [];
    return;
  }

  currentProfile = profileLinks.shift();
  console.log("Going to profile.");
  browser.tabs
    .update(instagramTab.id, { url: currentProfile })
    .then(() => {
      return new Promise((resolve) => {
        console.log("Starting request headers interception");

        browser.webRequest.onBeforeSendHeaders.addListener(
          interceptHeaders,
          {
            urls: ["https://www.instagram.com/api/graphql"],
            types: ["xmlhttprequest"],
          },
          ["requestHeaders"],
        );

        browser.webRequest.onHeadersReceived.addListener(
          interceptGraphql,
          {
            urls: ["https://www.instagram.com/api/graphql"],
            types: ["xmlhttprequest"],
          },
          ["blocking"],
        );

        setTimeout(resolve, 7000);
      });
    })
    .then(() => {
      extractProfiles(profileLinks);
    });
}

function handleMessages(request, sender, respond) {
  if (request.action === "profiles") {
    if (Array.isArray(request.data) && request.data.length > 0) {
      console.log("Recieved profile links.");
      console.log("Getting instagram tab.");
      browser.tabs
        .query({ windowId: startTab.windowId })
        .then(getInstaTab)
        .catch((err) => console.error(err));

      console.log("Checking instagram logged in status.");
      browser.cookies
        .get({
          name: "ds_user_id",
          url: "https://www.instagram.com/",
          storeId: startTab.cookieStoreId,
        })
        .then((cookie) => {
          if (!cookie) {
            browser.tabs.sendMessage(popupTab.id, { action: "login" });
          } else {
            extractProfiles(request.data);
          }
        })
        .catch((err) => console.error(err));

      if (canceled) canceled = false;
    }
  }

  if (request.action === "cancel") {
    resetGlobals();
    canceled = true;
  }

  if (request.action === "close") {
    browser.windows.remove(popupTab.windowId).then(() => {
      resetGlobals();
      canceled = true;
      popupTab = {};
    });
  }
}

browser.browserAction.onClicked.addListener(createPopup);
browser.runtime.onMessage.addListener(handleMessages);
