console.log("content script loaded");

let pageUrl = window.location.href;
const instaRegex =
  /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com)\/([A-Za-z0-9_\.]{1,30})\/?$/i;

const selectors = {
  name: "div > header > div > section > div > div > div > a > h2",
  image: "div > header > div > section > div > span > div > div > a > img",
  storyImage:
    "div > header > div > section > div > span > div > div > span > img",
  bio: "",
  bioMoreBtn: "",
};

function profileExtraction(displayName) {
  // let displayImage = document.querySelector(selectors.image);
  return {
    displayName: displayName.innerText,
    // displayImage: displayImage.src,
    url: pageUrl,
  };
}

const observer = new MutationObserver((mutations, obs) => {
  const displayName = document.querySelector(selectors.name);
  if (displayName) {
    console.log("Connecting to background.");
    let socket = browser.runtime.connect({ name: "profile-extraction-socket" });
    socket.postMessage({ action: "profile-loaded", url: pageUrl });

    socket.onMessage.addListener((request) => {
      console.log("Waiting initiation for extraction.");
      if (request.action === "extract-profile") {
        console.log("Extracting profile data.");
        let data = profileExtraction(displayName);
        console.log("Extracted profile data:", { data });
        socket.postMessage({ action: "profile-collected", data });
      }
    });
    obs.disconnect();
  }
});

if (instaRegex.test(pageUrl)) {
  // observer.observe(document.body, { childList: true, subtree: true });
}
