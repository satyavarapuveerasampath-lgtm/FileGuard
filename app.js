console.log("LATEST FILEGUARD VERSION LOADED");
const snapshotName = document.getElementById("snapshotName");
const fileInput = document.getElementById("fileInput");
const createSnapshotBtn = document.getElementById("createSnapshotBtn");
const snapshotList = document.getElementById("snapshotList");
const verifyInput = document.getElementById("verifyInput");
const summaryBar = document.getElementById("summaryBar");
const resultsBody = document.getElementById("resultsBody");
const selectedFiles = document.getElementById("selectedFiles");
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importInput = document.getElementById("importInput");
let selectedSnapshotId = null;
const searchInput=document.getElementById("searchInput");
const statusFilter=document.getElementById("statusFilter");
const downloadReportBtn=document.getElementById("downloadReportBtn");
const dropArea=document.getElementById("dropArea");
const browseBtn=document.getElementById("browseBtn");
const originalFileInput=document.getElementById("originalFile");
const modifiedFileInput=document.getElementById("modifiedFile");
const compareBtn=document.getElementById("compareBtn");
const comparisonSummary=document.getElementById("comparisonSummary");
const originalResults=document.getElementById("originalResults");
const modifiedResults=document.getElementById("modifiedResults");
const totalSnapshots=document.getElementById("totalSnapshots");
const totalFiles=document.getElementById("totalFiles");
const unchangedFiles=document.getElementById("unchangedFiles");
const changedFiles=document.getElementById("changedFiles");
const chartCanvas = document.getElementById("verificationChart");
const chartMessage = document.getElementById("chartMessage");
const dashboardSnapshotName =
    document.getElementById("dashboardSnapshotName");
const dashboardVerificationTime =
    document.getElementById("dashboardVerificationTime");
const historySelect = document.getElementById("historySelect");

let verificationHistoryRecords = [];
let verificationChart = null;
let allResults=[];
let lastVerifiedSnapshot=null;
let lastVerificationTime=null;
let db;

const dbReady = new Promise((resolve, reject) => {

    const request = indexedDB.open("FileGuardDB", 4);

    request.onupgradeneeded = function(event) {
        const database = event.target.result;

        if (!database.objectStoreNames.contains("snapshots")) {
            database.createObjectStore("snapshots", {
                keyPath: "id"
            });
        }
        if (!database.objectStoreNames.contains("verificationHistory")) {
            database.createObjectStore("verificationHistory", {
            keyPath: "id"
            });
        }
    };

    request.onsuccess = function(event) {
        db = event.target.result;
        console.log("Database opened!");
        resolve(db);
    };

    request.onerror = function(event) {
        console.error("Database opening failed!");
        console.error("Error:", request.error);
        reject(request.error);
    };

    request.onblocked = function() {
        console.error("Database opening is blocked!");
    };
});
async function exportSnapshots(){
    await dbReady;
    const transaction=db.transaction(
        ["snapshots"],
        "readonly"
    );
    const store=transaction.objectStore("snapshots");
    const request=store.getAll();
    request.onsuccess=function(){
        const snapshots=request.result;
        if (snapshots.length===0)
        {
            alert("No snapshots available to export!");
            return ;
        }
        const backup={
            app:"FileGuard",
            version:1,
            exportedAt: new Date().toISOString(),
            snapshots:snapshots
        };
        const jsonData=JSON.stringify(backup,null,2);
        const blob=new Blob(
            [jsonData],
            {type:"application/json"}
        );
        const url =URL.createObjectURL(blob);
        const link=document.createElement("a");
        link.href=url;
        link.download="fileguard-backup.json";
        link.click();
        setTimeout(()=>{
             URL.revokeObjectURL(url);
        },1000);
        alert("Snapshots exported successfully!");
    };
    request.onerror= function(){
        console.error("Export error:",request.error);
        alert("Could not export snapshots");

    };

}


async function importSnapshotsAtomically(snapshots) {

    await dbReady;

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            ["snapshots"],
            "readwrite"
        );

        const store = transaction.objectStore("snapshots");

        transaction.oncomplete = function() {
            resolve();
        };

        transaction.onerror = function() {
            reject(transaction.error);
        };

        transaction.onabort = function() {
            reject(transaction.error);
        };

        function importNext(index) {

            // All snapshots have been processed
            if (index >= snapshots.length) {
                return;
            }

            const snapshot = { ...snapshots[index] };

            const checkRequest = store.get(snapshot.id);

            checkRequest.onsuccess = function() {

                // If this ID already exists, generate a new one
                if (checkRequest.result) {
                    snapshot.id = crypto.randomUUID();
                }

                store.add(snapshot);

                // Process the next snapshot
                importNext(index + 1);
            };
        }

        importNext(0);
    });
}


async function handleImport(file){
    try{
        const text=await file.text();
        const backup = JSON.parse(text);
        if(backup.app!=="FileGuard"||backup.version!==1|| !Array.isArray(backup.snapshots))
        {
            throw new Error("Invalid FileGuard backup file");

        }
        if(backup.snapshots.length===0)
            throw new Error ("Backup contains no snapshots");
        const allaValid= backup.snapshots.every(validateSnapshot);
        if(!allaValid)
            throw new Error("Backup contains invalid snapshot data");
        await importSnapshotsAtomically(backup.snapshots);
        await loadSnapshots();
        alert (`${backup.snapshots.length} snapshots imported succesfully!`);

    }
    catch(error){
        console.error("Import failed:",error);
        alert("Import failed:"+error.message);
    }
}
async function saveSnapshot (snapshot)
{
    await dbReady;
    const transaction=db.transaction(
        ["snapshots"],
        "readwrite"
    );
    const store=transaction.objectStore("snapshots");
    store.add(snapshot);
    return new Promise((resolve,reject)=>{
       transaction.oncomplete = function() {
            console.log("Snapshot saved successfully!");
            resolve();
        };
        transaction.onerror = function() {
            reject(transaction.error);
        };
        transaction.onabort = function() {
            reject(transaction.error);
        };
    });
    

}
function displayResults(results) {
    resultsBody.innerHTML = "";

    results.forEach(result => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.textContent = result.name;

        const statusCell = document.createElement("td");

        const badge = document.createElement("span");
        badge.textContent = result.status;
        badge.className = `badge ${result.status}`;

        statusCell.appendChild(badge);

        const sizeCell = document.createElement("td");
        sizeCell.textContent =
            (result.size / 1024).toFixed(2) + " KB";

        const hashCell = document.createElement("td");

        hashCell.textContent = result.hash;
        row.appendChild(nameCell);
        row.appendChild(statusCell);
        row.appendChild(sizeCell);
        row.appendChild(hashCell)
        resultsBody.appendChild(row);
    });
}
function filterResults(){
    const searchText=searchInput.value.toLowerCase().trim();
    const selectedStatus=statusFilter.value;

    const filteredResults=allResults.filter(result=>{
        const matchesName=result.name.toLowerCase().includes(searchText);
        const matchesStatus=selectedStatus==="all"||
        result.status===selectedStatus;
        return matchesName&&matchesStatus;
    });
    displayResults(filteredResults);
}
async function verifyFiles(snapshot, currentFiles) {
    const results = [];
    const matchedFiles = new Set();

    const currentFileArray = [];

    // Calculate hashes for all selected files
    for (const file of currentFiles) {
        const hash = await generateHash(file);

        currentFileArray.push({
            file: file,
            hash: hash
        });
    }

    // Match saved files with current files
    for (const savedFile of snapshot.files) {

        // First try matching by hash
        let match = currentFileArray.find(item => {
            return !matchedFiles.has(item.file) &&
                item.hash === savedFile.hash;
        });

        // If hash doesn't match, try matching by filename
        if (!match) {
            match = currentFileArray.find(item => {
                return !matchedFiles.has(item.file) &&
                    item.file.name === savedFile.name;
            });
        }

        if (!match) {
            results.push({
                name: savedFile.name,
                status: "missing",
                size: savedFile.size,
                hash: savedFile.hash
            });

            continue;
        }

        matchedFiles.add(match.file);

        results.push({
            name: match.file.name,
            status: match.hash === savedFile.hash
                ? "unchanged"
                : "modified",
            size: match.file.size,
            hash: match.hash
        });
    }

    // Identify newly added files
    for (const item of currentFileArray) {
        if (!matchedFiles.has(item.file)) {
            results.push({
                name: item.file.name,
                status: "added",
                size: item.file.size,
                hash: item.hash
            });
        }
    }

    return results;
}
function validateSnapshot(snapshot) {

    // 1. Check the snapshot's basic structure
    if (
        !snapshot ||
        typeof snapshot !== "object" ||
        typeof snapshot.id !== "string" ||
        typeof snapshot.name !== "string" ||
        snapshot.name.trim() === "" ||
        typeof snapshot.createdAt !== "string" ||
        !Array.isArray(snapshot.files)
    ) {
        return false;
    }

    // 2. Validate the snapshot ID (UUID format)
    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(snapshot.id)) {
        return false;
    }

    // 3. Check whether createdAt is a valid date
    if (Number.isNaN(Date.parse(snapshot.createdAt))) {
        return false;
    }

    // 4. A valid snapshot must contain at least one file
    if (snapshot.files.length === 0) {
        return false;
    }

    // 5. Validate every file
    const allFilesValid = snapshot.files.every(file => {

        return (
            file &&
            typeof file === "object" &&

            typeof file.name === "string" &&
            file.name.trim() !== "" &&

            typeof file.size === "number" &&
            Number.isFinite(file.size) &&
            file.size >= 0 &&

            typeof file.type === "string" &&

            typeof file.lastModified === "number" &&
            Number.isFinite(file.lastModified) &&
            file.lastModified >= 0 &&

            typeof file.hash === "string" &&
            /^[a-f0-9]{64}$/i.test(file.hash)
        );
    });

    if (!allFilesValid) {
        return false;
    }

    // 6. Reject duplicate filenames
    const fileNames = snapshot.files.map(file => file.name);

    if (new Set(fileNames).size !== fileNames.length) {
        return false;
    }

    return true;
}

async function getSnapshot(id) {
    await dbReady;
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            ["snapshots"],
            "readonly"
        );
        const store = transaction.objectStore("snapshots");
        const request = store.get(id);
        request.onsuccess = function() {
            resolve(request.result);
        };
        request.onerror = function() {
            reject(request.error);
        };
    });
}
async function saveVerificationHistory(record) {
    await dbReady;

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            ["verificationHistory"],
            "readwrite"
        );

        const store = transaction.objectStore("verificationHistory");

        store.add(record);

        transaction.oncomplete = function() {
            resolve();
        };

        transaction.onerror = function() {
            reject(transaction.error);
        };

        transaction.onabort = function() {
            reject(transaction.error);
        };
    });
}


async function getLatestVerificationHistory() {
    await dbReady;

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            ["verificationHistory"],
            "readonly"
        );

        const store = transaction.objectStore("verificationHistory");
        const request = store.getAll();

        request.onsuccess = function() {
            const history = request.result;

            if (history.length === 0) {
                resolve(null);
                return;
            }

            // Sort newest verification first
            history.sort((a, b) => {
                return new Date(b.verifiedAt) - new Date(a.verifiedAt);
            });

            resolve(history[0]);
        };

        request.onerror = function() {
            reject(request.error);
        };
    });
}
async function loadVerificationHistory() {
    await dbReady;

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            ["verificationHistory"],
            "readonly"
        );

        const store = transaction.objectStore("verificationHistory");
        const request = store.getAll();

        request.onsuccess = function() {
            verificationHistoryRecords = request.result;

            // Show newest verification first
            verificationHistoryRecords.sort((a, b) => {
                return new Date(b.verifiedAt) -
                       new Date(a.verifiedAt);
            });

            historySelect.innerHTML = "";

            if (verificationHistoryRecords.length === 0) {
                historySelect.innerHTML =
                    '<option value="">No verification history</option>';

                resolve();
                return;
            }

            for (const record of verificationHistoryRecords) {
                const option = document.createElement("option");

                option.value = record.id;

                const date = new Date(
                    record.verifiedAt
                ).toLocaleString();

                option.textContent =
                    `${record.snapshotName} - ${date}`;

                historySelect.appendChild(option);
            }

            resolve();
        };

        request.onerror = function() {
            reject(request.error);
        };
    });
}
async function restoreLatestVerification(record=null) {
    try {
        const latest = record ||await getLatestVerificationHistory();

        // No verification history exists yet
        if (!latest) {
            updateVerificationChart();
            return;
        }

        // Restore the saved verification data
        allResults = latest.results;

        lastVerifiedSnapshot = {
            id: latest.snapshotId,
            name: latest.snapshotName
        };

        lastVerificationTime = new Date(latest.verifiedAt);

        // Restore dashboard labels
        dashboardSnapshotName.textContent =
            lastVerifiedSnapshot.name;

        dashboardVerificationTime.textContent =
            lastVerificationTime.toLocaleString();

        // Restore the dashboard counts
        const snapshots = await new Promise((resolve, reject) => {
            const transaction = db.transaction(
                ["snapshots"],
                "readonly"
            );

            const request = transaction
                .objectStore("snapshots")
                .getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

        updateDashboard(snapshots);

        // Restore the verification results table
        searchInput.value = "";
        statusFilter.value = "all";

        filterResults();

        // Restore the chart
        updateVerificationChart();

    } catch (error) {
        console.error("Could not restore verification history:", error);
    }
}
async function loadSnapshots() {
    await dbReady;
    const transaction = db.transaction(
        ["snapshots"],
        "readonly"
    )
    const store = transaction.objectStore("snapshots");
    const request = store.getAll();
    request.onsuccess = function() {
        const snapshots = request.result;
        updateDashboard(snapshots);
        snapshotList.innerHTML = "";
        snapshots.forEach(snapshot => {
            const li = document.createElement("li");
            const name = document.createElement("span");
            name.textContent =
                `${snapshot.name} - ${snapshot.files.length} files `;
            const verifyBtn = document.createElement("button");
            verifyBtn.textContent = "Verify";
            verifyBtn.className="verify-btn";
            verifyBtn.addEventListener("click", () => {
                selectedSnapshotId = snapshot.id;
                verifyInput.value = "";
                verifyInput.click();
            });
            const deleteBtn = document.createElement("button");
            deleteBtn.textContent = "Delete";
            deleteBtn.className="delete-btn";
            deleteBtn.addEventListener("click", async () => {
                await deleteSnapshot(snapshot.id);
            });
            li.appendChild(name);
            li.appendChild(verifyBtn);
            li.appendChild(deleteBtn);
            snapshotList.appendChild(li);
        });
    };
    request.onerror = function() {
        console.error("Could not load snapshots:", request.error);
    };
}

async function deleteSnapshot(id){
    await dbReady;
    const transaction=db.transaction(
        ["snapshots"],
        "readwrite"
    );
    const store=transaction.objectStore("snapshots");
    store.delete(id);
    transaction.oncomplete=function(){
        console.log("snapshot deleted!");
        loadSnapshots();
    };
    transaction.onerror = function() {
        console.error("Error deleting snapshot:", transaction.error);
    };
}
async function generateHash(file){
    const fileData=await file.arrayBuffer();
    const hashBuffer=await crypto.subtle.digest("SHA-256",fileData);
    const hashArray= new Uint8Array(hashBuffer);
    const hashHex= Array.from(hashArray).map(byte=>byte.toString(16).padStart(2,"0")).join("");
    return hashHex;
}
async function createSnapshot() {
    const name = snapshotName.value.trim();
    const files = fileInput.files;
    if (name === "") {
        alert("Please Enter a Snapshot Name!");
        return;
    }
    if (files.length === 0) {
        alert("Please Enter at least one file!");
        return;
    }
    const fileNames=Array.from(files).map(file=>file.name);
    const uniqueFileNames=new Set(fileNames);
    if(uniqueFileNames.size!==fileNames.length)
    {
        alert("Duplicate filenames detected! "+"Please select files with unique names.");
        return;
    }
    const fileDetails = [];
    for (let i = 0; i < files.length; i++) {
        const file = files[i]
        console.log("Generating hash for:", file.name);
        const hash = await generateHash(file);
        fileDetails.push({
            name: file.name,
            size: file.size,
            type: file.type,
            lastModified: file.lastModified,
            hash: hash
        });
    }
    
    const snapshot = {
        id: crypto.randomUUID(),
        name: name,
        createdAt: new Date().toISOString(),
        files: fileDetails
    }
    await saveSnapshot(snapshot);
    await loadSnapshots();
    alert("Snapshot created successfully!");
}
function downloadVerificationReport() {
    if (!lastVerifiedSnapshot || allResults.length === 0) {
        alert("Please verify a snapshot first!");
        return;
    }
    const unchanged=allResults.filter(
        result=>result.status==="unchanged"
    ).length;
    const modified=allResults.filter(
        result=>result.status==="modified"
    ).length;
    const missing=allResults.filter(
        result => result.status ==="missing"
    ).length;
    const added=allResults.filter(
        result=>result.status ==="added"
    ).length;
    let report = `
FILEGUARD - VERIFICATION REPORT
================================

Snapshot: ${lastVerifiedSnapshot.name}
Verification Date: ${lastVerificationTime.toLocaleString()}

SUMMARY
-------
Total Files: ${allResults.length}
Unchanged: ${unchanged}
Modified: ${modified}
Missing: ${missing}
Added: ${added}

FILE DETAILS
------------
`;

    for (const result of allResults) {
        report += `
File Name: ${result.name}
Status: ${result.status.toUpperCase()}
Size: ${result.size} bytes
SHA-256: ${result.hash}
----------------------------
`;
    }
    const blob = new Blob([report], {
        type: "text/plain"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "FileGuard-Verification-Report.txt";
    link.click()
    setTimeout(()=>{
        URL.revokeObjectURL(url);
    },1000);
}
async function readFile(file) {
    const content = await file.text();

    const lines = content.split(/\r?\n/);

    return lines;
}
function compareLines(originalLines, modifiedLines) {

    const m = originalLines.length;
    const n = modifiedLines.length;

    const dp = Array.from(
        { length: m + 1 },
        () => Array(n + 1).fill(0)
    );

    // Build DP table
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {

            if (originalLines[i - 1] === modifiedLines[j - 1]) {
                dp[i][j] = 1 + dp[i - 1][j - 1];
            } else {
                dp[i][j] = Math.max(
                    dp[i - 1][j],
                    dp[i][j - 1]
                );
            }
        }
    }

    const results = [];

    let i = m;
    let j = n;

    // Reconstruct differences
    while (i > 0 && j > 0) {

        if (originalLines[i - 1] === modifiedLines[j - 1]) {

            results.push({
                text: originalLines[i - 1],
                status: "unchanged",
                originalLineNumber: i,
                modifiedLineNumber: j
            });

            i--;
            j--;

        } else if (dp[i - 1][j] >= dp[i][j - 1]) {

            results.push({
                text: originalLines[i - 1],
                status: "removed",
                originalLineNumber: i
            });

            i--;

        } else {

            results.push({
                text: modifiedLines[j - 1],
                status: "added",
                modifiedLineNumber: j
            });

            j--;
        }
    }

    while (i > 0) {

        results.push({
            text: originalLines[i - 1],
            status: "removed",
            originalLineNumber: i
        });

        i--;
    }

    while (j > 0) {

        results.push({
            text: modifiedLines[j - 1],
            status: "added",
            modifiedLineNumber: j
        });

        j--;
    }

    return results.reverse();
}
function createAlignedRows(results) {

    const rows = [];
    let i = 0;

    while (i < results.length) {

        // Unchanged line
        if (results[i].status === "unchanged") {

            rows.push({
                original: results[i],
                modified: results[i]
            });

            i++;
            continue;
        }

        // Collect consecutive changes
        const removedLines = [];
        const addedLines = [];

        while (
            i < results.length &&
            results[i].status !== "unchanged"
        ) {

            if (results[i].status === "removed") {
                removedLines.push(results[i]);
            }

            else if (results[i].status === "added") {
                addedLines.push(results[i]);
            }

            i++;
        }

        // Pair removed and added lines
        const maxLength = Math.max(
            removedLines.length,
            addedLines.length
        );

        for (let j = 0; j < maxLength; j++) {

            rows.push({
                original: removedLines[j] || null,
                modified: addedLines[j] || null
            });

        }
    }

    return rows;
}
async function compareSelectedFiles() {
    const originalFile=originalFileInput.files[0];
    const modifiedFile=modifiedFileInput.files[0];

    if(!originalFile|| !modifiedFile){
        alert("Please select both files!");
        return;
    }
    const MAX_FILE_SIZE = 2 * 1024 * 1024;

    if (
        originalFile.size > MAX_FILE_SIZE ||
        modifiedFile.size > MAX_FILE_SIZE
    ) {
        alert("Files must be smaller than 2 MB for comparison.");
        return;
    }
    try{
        const originalLines=await readFile(originalFile);
        const modifiedLines=await readFile(modifiedFile);
        const MAX_DP_CELLS = 1000000;

        const totalCells =
            originalLines.length * modifiedLines.length;

        if (totalCells > MAX_DP_CELLS) {
            alert(
                "These files contain too many lines to compare efficiently. " +
                "Try smaller files."
            );
            return;
        }
        const results =compareLines(
            originalLines,
            modifiedLines
        );

        displayComparisonResults(results);

    }catch(error) {
        console.error("Comparison failed:",error);
        alert("Could not compare files.");
    }
}
function displayComparisonResults(results) {

    originalResults.innerHTML = "";
    modifiedResults.innerHTML = "";
    comparisonSummary.innerHTML = "";

    const added = results.filter(
        result => result.status === "added"
    ).length;

    const removed = results.filter(
        result => result.status === "removed"
    ).length;

    const unchanged = results.filter(
        result => result.status === "unchanged"
    ).length;

    comparisonSummary.textContent =
        `Unchanged: ${unchanged} | Added: ${added} | Removed: ${removed}`;

    const rows = createAlignedRows(results);

    function createLine(result, side) {

        const line = document.createElement("div");
        line.classList.add("diff-line");

        if (!result) {
            line.classList.add("diff-empty");
            line.textContent = " ";
            return line;
        }

        const number = document.createElement("span");

        number.textContent =
            side === "original"
                ? result.originalLineNumber
                : result.modifiedLineNumber;

        const content = document.createElement("span");
        content.textContent = result.text;

        line.appendChild(number);
        line.appendChild(content);

        line.classList.add(
            result.status === "added"
                ? "diff-added"
                : result.status === "removed"
                    ? "diff-removed"
                    : "diff-unchanged"
        );

        return line;
    }

    rows.forEach(row => {

        originalResults.appendChild(
            createLine(row.original, "original")
        );

        modifiedResults.appendChild(
            createLine(row.modified, "modified")
        );

    });
}
function updateDashboard(snapshots) {

    totalSnapshots.textContent = snapshots.length;

    const fileCount = snapshots.reduce(
        (total, snapshot) => total + snapshot.files.length,
        0
    );

    totalFiles.textContent = fileCount;

    const unchanged = allResults.filter(
        result => result.status === "unchanged"
    ).length;

    const modified = allResults.filter(
        result => result.status === "modified"
    ).length;

    const missing = allResults.filter(
        result => result.status === "missing"
    ).length;

    const added = allResults.filter(
        result => result.status === "added"
    ).length;

    unchangedFiles.textContent = unchanged;

    changedFiles.textContent =
        modified + missing + added;
}
function updateVerificationChart() {

    const unchanged = allResults.filter(
        result => result.status === "unchanged"
    ).length;

    const modified = allResults.filter(
        result => result.status === "modified"
    ).length;

    const missing = allResults.filter(
        result => result.status === "missing"
    ).length;

    const added = allResults.filter(
        result => result.status === "added"
    ).length;

    const total = unchanged + modified + missing + added;

    if (total === 0) {
        chartMessage.textContent = "No verification results available.";
        chartMessage.style.display = "block";

        if (verificationChart) {
            verificationChart.destroy();
            verificationChart = null;
        }

        return;
    }

    chartMessage.style.display = "none";

    const chartData = {
        labels: ["Unchanged", "Modified", "Missing", "Added"],

        datasets: [{
            data: [unchanged, modified, missing, added],

            backgroundColor: [
                "#16a34a",
                "#eab308",
                "#dc2626",
                "#2563eb"
            ],

            borderWidth: 2
        }]
    };

    if (verificationChart) {

        verificationChart.data = chartData;
        verificationChart.update();

    } else {

        verificationChart = new Chart(chartCanvas, {
            type: "doughnut",

            data: chartData,

            options: {
                responsive: true,

                plugins: {
                    legend: {
                        position: "bottom"
                    }
                }
            }
        });

    }
}
compareBtn.addEventListener("click", compareSelectedFiles);

downloadReportBtn.addEventListener("click", downloadVerificationReport);

createSnapshotBtn.addEventListener("click",async ()=>{
    try{
        console.log("Starting snapshot creation...");
        await createSnapshot();
        console.log("Snapshot creation completed!");
    }
    catch (error)
    {
        console.error("Snapshot creation failed!");
        console.error("Error name:", error.name);
        console.error("Error message:", error.message);
        console.error("Full error:", error);
        alert("Could not create snapshot. Please try again.")
    }
})
fileInput.addEventListener("change", async () => {

    const files = fileInput.files;

    selectedFiles.innerHTML = "";

    if (files.length === 0) {
        selectedFiles.textContent = "No files selected.";
        return;
    }
 
    for (const file of files) {

        const hash = await generateHash(file);
        const sizeInKB = (file.size / 1024).toFixed(2);

        const container = document.createElement("div");

        const heading = document.createElement("h3");
        heading.textContent = file.name;

        const size = document.createElement("p");
        size.textContent = `Size: ${sizeInKB} KB`;

        const type = document.createElement("p");
        type.textContent = `Type: ${file.type || "Unknown"}`;

        const modified = document.createElement("p");
        modified.textContent =
            `Last Modified: ${new Date(file.lastModified).toLocaleString()}`;

        const fingerprint = document.createElement("p");
        fingerprint.textContent = `SHA-256: ${hash}`;

        container.append(
            heading,
            size,
            type,
            modified,
            fingerprint
        );

        selectedFiles.appendChild(container);
    }
});
verifyInput.addEventListener("change", async () => {
    try {
        const currentFiles = verifyInput.files;
        if (currentFiles.length === 0) {
            return;
        }
        const snapshot = await getSnapshot(selectedSnapshotId);
        if (!snapshot) {
            alert("Snapshot not found!");
            return;
        }
        const results = await verifyFiles(
            snapshot,
            currentFiles
        );
        allResults=results;
        lastVerifiedSnapshot = snapshot;
        lastVerificationTime = new Date();
        const verificationRecord = {
            id: crypto.randomUUID(),
            snapshotId: snapshot.id,
            snapshotName: snapshot.name,
            verifiedAt: lastVerificationTime.toISOString(),
            results: results
        };

        await loadVerificationHistory();
        dashboardSnapshotName.textContent =
         lastVerifiedSnapshot.name;

        dashboardVerificationTime.textContent =
         lastVerificationTime.toLocaleString();
        const snapshots = await new Promise((resolve, reject) => {
        const transaction = db.transaction(["snapshots"], "readonly");
        const request = transaction.objectStore("snapshots").getAll ();

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        });

        updateDashboard(snapshots);
        searchInput.value="";
        statusFilter.value="all";

        filterResults();
        updateVerificationChart();
        console.log("Verification completed:", results);
    } 
    catch (error) {
        console.error("Verification failed:", error)
        alert("Could not verify files. Please try again.");
    }

});
exportBtn.addEventListener("click",async()=>{
   try{
    await exportSnapshots();}
    catch (error)
    {
        console.error("Export failed:",error);
        alert("Export Failed!");
    }
});
importBtn.addEventListener("click",async()=>{
    importInput.click();

});
importInput.addEventListener("change",async()=>{
    const file=importInput.files[0];
    if(!file)return;
    await handleImport(file);
    importInput.value="";

});
searchInput.addEventListener("input",filterResults);
statusFilter.addEventListener("change",filterResults);
browseBtn.addEventListener("click",()=>{
    fileInput.click();
});
dropArea.addEventListener("dragover",(event)=>{
    event.preventDefault();
    dropArea.classList.add("drag-over");
});
dropArea.addEventListener("dragleave",()=>{
    dropArea.classList.remove("drag-over");

});
dropArea.addEventListener("drop",(event)=>{
    event.preventDefault();
    dropArea.classList.remove("drag-over");
    const files = event.dataTransfer.files;
    fileInput.files = files;
    fileInput.dispatchEvent(new Event("change"));


});
historySelect.addEventListener("change", async () => {

    const selectedId = historySelect.value;

    if (!selectedId) return;

    const selectedRecord = verificationHistoryRecords.find(
        record => record.id === selectedId
    );

    if (selectedRecord) {
        await restoreLatestVerification(selectedRecord);
    }
});
dbReady
    .then(async () => {
        console.log("Database is ready!");

        await loadSnapshots();

        await loadVerificationHistory();

        await restoreLatestVerification();
    })
    .catch(error => {
        console.error("Database initialization failed:", error);
    });