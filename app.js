const API_URL = ""; // Same-origin FastAPI. Change to "http://127.0.0.1:8000" only if hosting the UI separately.
const form = document.getElementById("loanForm");
const submitBtn = document.getElementById("submitBtn");
const formError = document.getElementById("formError");
const emptyState = document.getElementById("emptyState");
const resultContent = document.getElementById("resultContent");
const historyBody = document.getElementById("historyBody");
const HISTORY_KEY = "credence_assessment_history_v1";
let lastAssessment = null;

const $ = (id) => document.getElementById(id);
const number = (value) => Number(value);
const money = (value) => new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", maximumFractionDigits:0}).format(value);

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2600);
}
function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); }
  catch { return []; }
}
function saveHistory(items) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 30)));
  renderHistory();
}
function renderHistory() {
  const items = getHistory();
  $("totalCount").textContent = items.length;
  const high = items.filter(x => x.label === 1).length;
  $("highCount").textContent = high;
  $("highProgress").style.width = items.length ? `${(high/items.length)*100}%` : "0%";
  if (!items.length) {
    historyBody.innerHTML = '<tr class="empty-row"><td colspan="6">No assessments yet. Your results will appear here.</td></tr>';
    return;
  }
  historyBody.innerHTML = items.map(item => `
    <tr>
      <td><span class="table-id">${escapeHtml(item.id)}</span></td>
      <td>${item.age} years</td>
      <td>${money(item.amount)}</td>
      <td>${(item.probability*100).toFixed(2)}%</td>
      <td><span class="table-result ${item.label === 1 ? "high" : ""}">${item.label === 1 ? "HIGH RISK" : "LOW RISK"}</span></td>
      <td>${escapeHtml(item.time)}</td>
    </tr>`).join("");
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function readPayload() {
  const data = new FormData(form);
  const payload = Object.fromEntries(data.entries());
  ["person_age","person_income","person_emp_length","loan_amnt","loan_int_rate","loan_percent_income","cb_person_cred_hist_length"].forEach(k => payload[k] = number(payload[k]));
  return payload;
}
function validatePayload(p) {
  if (p.person_age < 19 || p.person_age > 59) return "Applicant age must be between 19 and 59.";
  if (p.person_income <= 0 || p.loan_amnt <= 0) return "Income and loan amount must be greater than zero.";
  if (p.person_emp_length < 0 || p.person_emp_length > 60) return "Employment length must be between 0 and 60 years.";
  if (p.loan_int_rate <= 0 || p.loan_int_rate > 40) return "Interest rate must be greater than 0 and at most 40%.";
  if (p.loan_percent_income < 0 || p.loan_percent_income > 1) return "Loan-to-income value must be between 0 and 1.";
  if (p.cb_person_cred_hist_length < 0) return "Credit history length cannot be negative.";
  return "";
}
function setLoading(loading) {
  submitBtn.disabled = loading;
  submitBtn.classList.toggle("loading", loading);
  submitBtn.querySelector(".button-text").textContent = loading ? "Analyzing application…" : "Run risk assessment";
}
function renderResult(result, payload) {
  const probability = Number(result.default_probability);
  const label = Number(result.default_prediction);
  const threshold = Number(result.threshold);
  if (!Number.isFinite(probability) || !Number.isFinite(label) || !Number.isFinite(threshold)) {
    throw new Error("The API returned an unexpected response. Check the response fields.");
  }
  const high = label === 1;
  lastAssessment = {result, payload};
  emptyState.classList.add("hidden");
  resultContent.classList.remove("hidden");
  $("resultStatus").textContent = "PREDICTION READY";
  $("riskBanner").classList.toggle("high", high);
  $("riskLabel").textContent = high ? "HIGH RISK" : "LOW RISK";
  $("riskDescription").textContent = high ? "At or above the model threshold" : "Below the model threshold";
  $("riskIcon").textContent = high ? "!" : "✓";
  $("probabilityValue").innerHTML = `${(probability*100).toFixed(2)}<span>%</span>`;
  $("thresholdValue").textContent = `${(threshold*100).toFixed(1)}%`;
  $("probabilityBar").style.width = `${Math.max(0, Math.min(100, probability*100))}%`;
  $("probabilityBar").classList.toggle("high-fill", high);
  $("thresholdMarker").style.left = `${Math.max(0, Math.min(100, threshold*100))}%`;
  $("decisionValue").textContent = high ? "HIGH RISK (1)" : "LOW RISK (0)";
  $("comparisonValue").textContent = probability >= threshold ? "At / above threshold" : "Below threshold";
  $("resultFooterText").textContent = `Prediction completed · ${new Date().toLocaleTimeString()}`;
  const items = getHistory();
  items.unshift({
    id: `CR-${Date.now().toString().slice(-7)}`,
    age: payload.person_age,
    amount: payload.loan_amnt,
    probability, label,
    time: new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})
  });
  saveHistory(items);
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  formError.textContent = "";
  const payload = readPayload();
  const error = validatePayload(payload);
  if (error) { formError.textContent = error; return; }
  setLoading(true);
  try {
    const response = await fetch(`${API_URL}/predict`, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify(payload)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = Array.isArray(body.detail) ? body.detail.map(x => `${x.loc?.join(".")}: ${x.msg}`).join("; ") : body.detail;
      throw new Error(detail || `Request failed with HTTP ${response.status}`);
    }
    renderResult(body, payload);
    showToast("Assessment completed successfully.");
  } catch (error) {
    formError.textContent = `${error.message}. Confirm the FastAPI server is running at ${location.origin}.`;
    showToast("Could not complete assessment.");
  } finally {
    setLoading(false);
  }
});
$("resetBtn").addEventListener("click", () => {
  form.reset();
  formError.textContent = "";
  showToast("Form reset.");
});
$("clearHistoryBtn").addEventListener("click", () => {
  if (confirm("Clear assessment history stored in this browser?")) {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
    showToast("History cleared.");
  }
});
$("reportBtn").addEventListener("click", () => {
  if (!lastAssessment) return;
  const {result, payload} = lastAssessment;
  const text = [
    "CREDENCE — CREDIT RISK ASSESSMENT",
    `Generated: ${new Date().toLocaleString()}`,
    "",
    `Predicted result: ${result.result || (Number(result.default_prediction) ? "high risk" : "low risk").toUpperCase()}`,
    `Default probability: ${(Number(result.default_probability)*100).toFixed(2)}%`,
    `Classification threshold: ${(Number(result.threshold)*100).toFixed(2)}%`,
    `Prediction label: ${result.default_prediction}`,
    "",
    "APPLICANT INPUT",
    ...Object.entries(payload).map(([key,value]) => `${key}: ${value}`),
    "",
    "Note: This is a machine-learning estimate, not a lending decision or a guarantee of repayment."
  ].join("\n");
  const blob = new Blob([text], {type:"text/plain;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "credit-risk-assessment.txt"; a.click();
  URL.revokeObjectURL(url);
});
async function checkApi() {
  try {
    const response = await fetch(`${API_URL}/`, {cache:"no-store"});
    $("apiStatus").textContent = response.ok ? "Connected" : "Unavailable";
    $("apiStatus").style.color = response.ok ? "var(--green)" : "var(--red)";
  } catch {
    $("apiStatus").textContent = "Offline";
    $("apiStatus").style.color = "var(--red)";
  }
}
$("todayLabel").textContent = new Date().toLocaleDateString([], {weekday:"short", month:"short", day:"numeric", year:"numeric"}).toUpperCase();
renderHistory();
checkApi();
