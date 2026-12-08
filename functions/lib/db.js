"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDb = getDb;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const config_1 = require("./config");
let cachedDb = null;
/**
 * Returns the singleton Firestore Admin instance bound to ApnaChit's named database.
 */
function getDb() {
    if (cachedDb) {
        return cachedDb;
    }
    const app = (0, app_1.getApps)().length > 0 ? (0, app_1.getApp)() : (0, app_1.initializeApp)();
    cachedDb =
        config_1.FIRESTORE_DATABASE_ID && config_1.FIRESTORE_DATABASE_ID !== '(default)'
            ? (0, firestore_1.getFirestore)(app, config_1.FIRESTORE_DATABASE_ID)
            : (0, firestore_1.getFirestore)(app);
    return cachedDb;
}
//# sourceMappingURL=db.js.map