const instaRegex =
  /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com)\/([A-Za-z0-9_\.]{1,30})\/?$/i;
const startBtn = document.getElementById("start-btn");
const fileNameDisplay = document.getElementById("file-name-display");
const cancelBtn = document.getElementById("cancel-btn");
const toastContainer = document.querySelector("#toast-container");
const toast = document.querySelector("div#toast-container > div.toast");
const toastText = toast.querySelector("span.toast-text");

let fileData = [];

function fileReadAsync(file) {
  return new Promise((resovle, reject) => {
    const reader = new FileReader();
    reader.onload = () => resovle(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

async function handleUpload(event) {
  try {
    let files = event.target.files;
    if (files.length > 1) throw new Error("Only one file per maybe sir!");
    let file = files[0];
    let text = await fileReadAsync(file);
    let data = text.split("\r\n");

    fileNameDisplay.textContent = file.name;
    fileNameDisplay.style.fontStyle = "normal";
    fileNameDisplay.style.color = "var(--color-light)";

    if (data.length === 0) throw new Error("No instagram profiles in file");
    data.forEach((url) => {
      if (!instaRegex.test(url)) {
        throw new Error(`Invalid url in file: ${url}`);
      }
    });

    fileData = data;
    startBtn.disabled = false;
    cancelBtn.disabled = false;
  } catch (err) {
    console.error(err);
  }
}

function startProcess() {
  browser.runtime.sendMessage({ action: "profiles", data: fileData });
}

function handleClose() {
  fileData = [];
  browser.runtime.sendMessage({ action: "close" });
}

function showToast(message, type = "success", duration = 3000) {
  toastContainer.style.display = "flex";
  toast.classList.add(type);
  toastText.innerHTML = message;

  setTimeout(() => {
    toast.classList.add("show");
  }, 10);

  setTimeout(() => {
    toast.classList.remove("show");
    toastContainer.style.display = "none";
  }, duration);
}

document.getElementById("input-file").addEventListener("change", handleUpload);
document.getElementById("close-popup").addEventListener("click", handleClose);
startBtn.addEventListener("click", startProcess);
cancelBtn.addEventListener("click", () => {
  browser.runtime.sendMessage({ action: "cancel" });
  startBtn.textContent = "Retry";
  startBtn.disabled = false;
  showToast("Extraction canceled, click 'Retry' when ready.", "error");
});

browser.runtime.onMessage.addListener((request) => {
  if (request.action === "login") {
    showToast("Please login to continue.", "error");
  }

  if (request.action === "reset") {
    fileData = [];
  }

  if (request.action === "csv-download") {
    let blob = new Blob([request.data], { type: "text/csv;charset=utf-8;" });
    let link = document.getElementById("csv-download-btn");
    let url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", "instagram-profiles.csv");
    link.classList.remove("download-disabled");
    showToast("Profile extracted successfully, click 'Download' when ready.");
  }
});
