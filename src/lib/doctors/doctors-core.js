// Doctors (faculty members) — standalone CRUD core for Zeref task «الدكاترة» (21 Dec 2026).
// A doctor is an independent record, NOT a system user (per live task text).
// Pure logic, no DOM: the page (doctors.html) and the tests (doctors.test.js) share this file.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DoctorsCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var ACADEMIC_DEGREES = ["أستاذ", "أستاذ مشارك", "أستاذ مساعد", "محاضر", "معيد"];
  var STATUSES = ["نشط", "غير نشط"];

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  // Yemeni/international phone: optional +, digits, spaces/dashes allowed, 7–15 digits.
  var PHONE_RE = /^\+?[\d\s-]{7,20}$/;

  function normalize(value) {
    return String(value == null ? "" : value).trim();
  }
  function normalizeKey(value) {
    return normalize(value).toLowerCase();
  }

  // Returns { ok, errors: {field: message}, value: cleanedDoctor }
  // existing: array of doctors; excludeId: id being edited (uniqueness skips itself).
  function validateDoctor(input, existing, excludeId) {
    input = input || {};
    existing = existing || [];
    var value = {
      fullName: normalize(input.fullName),
      employeeNumber: normalize(input.employeeNumber),
      specialization: normalize(input.specialization),
      academicDegree: normalize(input.academicDegree),
      email: normalize(input.email),
      phone: normalize(input.phone),
      status: STATUSES.indexOf(normalize(input.status)) >= 0 ? normalize(input.status) : "نشط",
    };
    var errors = {};

    if (!value.fullName) errors.fullName = "الاسم الكامل مطلوب";
    if (!value.employeeNumber) errors.employeeNumber = "الرقم الوظيفي / الجامعي مطلوب";
    if (!value.specialization) errors.specialization = "التخصص / القسم الأكاديمي مطلوب";
    if (value.academicDegree && ACADEMIC_DEGREES.indexOf(value.academicDegree) < 0) {
      errors.academicDegree = "الدرجة العلمية يجب أن تكون من القائمة";
    }
    if (value.email && !EMAIL_RE.test(value.email))
      errors.email = "صيغة البريد الإلكتروني غير صحيحة";
    if (value.phone) {
      var digits = value.phone.replace(/\D/g, "");
      if (!PHONE_RE.test(value.phone) || digits.length < 7 || digits.length > 15) {
        errors.phone = "صيغة رقم الهاتف غير صحيحة";
      }
    }

    existing.forEach(function (d) {
      if (excludeId != null && d.id === excludeId) return;
      if (
        value.employeeNumber &&
        normalizeKey(d.employeeNumber) === normalizeKey(value.employeeNumber)
      ) {
        errors.employeeNumber = "الرقم الوظيفي مستخدم مسبقًا — يجب أن يكون فريدًا";
      }
      if (value.email && d.email && normalizeKey(d.email) === normalizeKey(value.email)) {
        errors.email = "البريد الإلكتروني مستخدم مسبقًا — يجب أن يكون فريدًا";
      }
    });

    return { ok: Object.keys(errors).length === 0, errors: errors, value: value };
  }

  function createStore(seed) {
    var doctors = (seed || []).slice();
    var nextId =
      doctors.reduce(function (m, d) {
        return Math.max(m, d.id || 0);
      }, 0) + 1;

    return {
      list: function () {
        return doctors.slice();
      },
      get: function (id) {
        return (
          doctors.filter(function (d) {
            return d.id === id;
          })[0] || null
        );
      },
      add: function (input) {
        var v = validateDoctor(input, doctors, null);
        if (!v.ok) return { ok: false, errors: v.errors };
        var doctor = Object.assign({ id: nextId++ }, v.value);
        doctors.push(doctor);
        return { ok: true, doctor: doctor };
      },
      update: function (id, input) {
        var idx = doctors.findIndex(function (d) {
          return d.id === id;
        });
        if (idx < 0) return { ok: false, errors: { id: "الدكتور غير موجود" } };
        var v = validateDoctor(input, doctors, id);
        if (!v.ok) return { ok: false, errors: v.errors };
        doctors[idx] = Object.assign({ id: id }, v.value);
        return { ok: true, doctor: doctors[idx] };
      },
      remove: function (id) {
        var before = doctors.length;
        doctors = doctors.filter(function (d) {
          return d.id !== id;
        });
        return doctors.length < before;
      },
      // Search by name / employee number / specialization / email; filter by
      // specialization (department) and status. Empty filter = no filtering.
      search: function (query, filters) {
        filters = filters || {};
        var q = normalizeKey(query);
        return doctors.filter(function (d) {
          if (filters.specialization && d.specialization !== filters.specialization) return false;
          if (filters.status && d.status !== filters.status) return false;
          if (!q) return true;
          return [d.fullName, d.employeeNumber, d.specialization, d.email].some(function (f) {
            return normalizeKey(f).indexOf(q) >= 0;
          });
        });
      },
      specializations: function () {
        var seen = {};
        doctors.forEach(function (d) {
          if (d.specialization) seen[d.specialization] = true;
        });
        return Object.keys(seen).sort();
      },
    };
  }

  return {
    ACADEMIC_DEGREES: ACADEMIC_DEGREES,
    STATUSES: STATUSES,
    validateDoctor: validateDoctor,
    createStore: createStore,
  };
});
