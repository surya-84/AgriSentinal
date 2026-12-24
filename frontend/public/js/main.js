document.addEventListener("DOMContentLoaded", () => {
  // 1. Demo login quick-fill buttons
  document.querySelectorAll("[data-demo-email]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const emailInput = document.getElementById("loginEmail");
      const passInput = document.getElementById("loginPassword");
      if (emailInput && passInput) {
        emailInput.value = btn.getAttribute("data-demo-email");
        passInput.value = btn.getAttribute("data-demo-password");
        emailInput.closest("form")?.submit();
      }
    });
  });

  // 2. Crop photo upload preview + drag/drop + sample leaf selector
  const fileInput = document.getElementById("cropImageInput");
  const dropZone = document.getElementById("cropUploadZone");
  const previewWrap = document.getElementById("cropPreviewWrap");
  const previewImg = document.getElementById("cropPreviewImg");
  const previewMeta = document.getElementById("cropPreviewMeta");
  const sampleInput = document.getElementById("sampleImageInput");

  function showPreview(src, label) {
    if (!previewImg || !previewWrap) return;
    previewImg.src = src;
    previewWrap.classList.remove("d-none");
    if (previewMeta) previewMeta.textContent = label;
  }

  if (fileInput && dropZone) {
    dropZone.addEventListener("click", () => fileInput.click());

    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });

    dropZone.addEventListener("dragleave", () => {
      dropZone.classList.remove("drag-over");
    });

    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      if (e.dataTransfer?.files?.length) {
        fileInput.files = e.dataTransfer.files;
        fileInput.dispatchEvent(new Event("change"));
      }
    });

    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (sampleInput) sampleInput.value = "";
      document
        .querySelectorAll(".sample-chip")
        .forEach((el) => el.classList.remove("selected"));
      const reader = new FileReader();
      reader.onload = (ev) => {
        showPreview(
          ev.target.result,
          `${file.name} (${Math.round(file.size / 1024)} KB)`,
        );
      };
      reader.readAsDataURL(file);
    });
  }

  document.querySelectorAll(".sample-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const sampleName = chip.getAttribute("data-sample-name");
      const sampleUrl = chip.getAttribute("data-sample-url");
      if (sampleInput) sampleInput.value = sampleName;
      if (fileInput) fileInput.value = "";
      document
        .querySelectorAll(".sample-chip")
        .forEach((el) => el.classList.remove("selected"));
      chip.classList.add("selected");
      showPreview(sampleUrl, `Sample Image: ${sampleName}`);
    });
  });

  // 3. Auto-sync Field when Crop changes on Diagnosis form
  const cropSelect = document.getElementById("diagnosisCropSelect");
  const fieldHidden = document.getElementById("diagnosisFieldId");
  if (cropSelect && fieldHidden) {
    const syncField = () => {
      const opt = cropSelect.options[cropSelect.selectedIndex];
      const fId = opt?.getAttribute("data-field-id");
      if (fId) fieldHidden.value = fId;
    };
    cropSelect.addEventListener("change", syncField);
    syncField();
  }

  // 4. Interactive GPS Field Registration Map (Leaflet)
  const fieldMapEl = document.getElementById("fieldPickerMap");
  if (fieldMapEl && window.L) {
    const latInput = document.getElementById("fieldLatitude");
    const lngInput = document.getElementById("fieldLongitude");
    const startLat = parseFloat(latInput?.value) || 16.4307;
    const startLng = parseFloat(lngInput?.value) || 80.5521;

    const map = L.map("fieldPickerMap").setView([startLat, startLng], 7);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    let marker = L.marker([startLat, startLng], { draggable: true }).addTo(map);

    function setCoords(lat, lng) {
      if (latInput) latInput.value = Number(lat).toFixed(5);
      if (lngInput) lngInput.value = Number(lng).toFixed(5);
      marker.setLatLng([lat, lng]);
    }

    map.on("click", (e) => setCoords(e.latlng.lat, e.latlng.lng));
    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      setCoords(pos.lat, pos.lng);
    });

    const gpsBtn = document.getElementById("useGpsBtn");
    if (gpsBtn && navigator.geolocation) {
      gpsBtn.addEventListener("click", () => {
        gpsBtn.disabled = true;
        gpsBtn.innerHTML =
          '<i class="fa-solid fa-spinner fa-spin me-1"></i> Locating...';
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setCoords(pos.coords.latitude, pos.coords.longitude);
            map.setView([pos.coords.latitude, pos.coords.longitude], 13);
            gpsBtn.disabled = false;
            gpsBtn.innerHTML =
              '<i class="fa-solid fa-location-crosshairs me-1"></i> GPS Locked';
          },
          () => {
            gpsBtn.disabled = false;
            gpsBtn.innerHTML =
              '<i class="fa-solid fa-location-crosshairs me-1"></i> Use My GPS';
            alert(
              "Browser geolocation unavailable. Click anywhere on the map to pin your field.",
            );
          },
        );
      });
    }
  }

  // 5. Geospatial Monitoring Map
  const geoMapEl = document.getElementById("geoMonitorMap");
  if (geoMapEl && window.L) {
    const rawMarkers = geoMapEl.getAttribute("data-markers");
    const markers = rawMarkers ? JSON.parse(rawMarkers) : [];
    const center = markers.length
      ? [markers[0].latitude, markers[0].longitude]
      : [17.385, 78.4867];
    const map = L.map("geoMonitorMap").setView(center, markers.length ? 7 : 5);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    const colorByRisk = {
      Low: "#16a34a",
      Moderate: "#d97706",
      High: "#ea580c",
      Critical: "#dc2626",
    };

    const bounds = [];
    markers.forEach((m) => {
      const col = colorByRisk[m.riskLevel] || "#16a34a";
      const circle = L.circleMarker([m.latitude, m.longitude], {
        radius: 10,
        fillColor: col,
        color: "#ffffff",
        weight: 2,
        fillOpacity: 0.9,
      }).addTo(map);

      circle.bindPopup(`
        <div style="min-width:190px">
          <strong>${m.fieldName}</strong><br/>
          <small class="text-muted">${m.district}, ${m.state}</small><hr class="my-1"/>
          <div><strong>Crop:</strong> ${m.cropName}</div>
          <div><strong>Risk:</strong> <span style="color:${col};font-weight:700">${m.riskLevel}</span></div>
          <div><strong>Condition:</strong> ${m.primaryCondition}</div>
          ${m.diagnosisId ? `<a href="/diagnosis/${m.diagnosisId}" class="d-inline-block mt-1">View Report &rarr;</a>` : ""}
        </div>
      `);
      bounds.push([m.latitude, m.longitude]);
    });

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [35, 35] });
    }
  }
});
