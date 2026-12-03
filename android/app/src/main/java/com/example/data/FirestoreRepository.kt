package com.example.data

import android.content.Context
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.net.Uri
import androidx.core.content.FileProvider
import com.example.R
import com.example.domain.AppLanguage
import com.example.domain.GeoUtils
import com.example.domain.LanguageStore
import com.example.domain.LogisticsConstants
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import java.io.File
import java.io.FileOutputStream

class FirestoreRepository(
    private val db: FirebaseFirestore,
    private val auth: FirebaseAuth = Firebase.auth
) {
    constructor(context: Context) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private fun isEn(): Boolean = LanguageStore.current == AppLanguage.EN

    private fun requireUserId(): String {
        val uid = auth.currentUser?.uid
        if (uid.isNullOrBlank()) {
            throw IllegalStateException(
                if (isEn()) "You must sign in with Google to continue."
                else "Devam etmek için Google ile giriş yapmalısınız."
            )
        }
        return uid
    }

    private fun <T> Query.observeCollection(
        uid: String,
        path: String,
        clazz: Class<T>
    ): Flow<List<T>> = flow {
        if (uid.isBlank() || auth.currentUser?.uid != uid) {
            emit(emptyList())
            return@flow
        }
        emitAll(
            snapshots()
                .map { snapshot ->
                    snapshot.toObjects(clazz, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val exceptionToLog = firestoreError ?: (error as? Exception)
                    if (exceptionToLog != null && auth.currentUser?.uid == uid) {
                        handleFirestoreError(exceptionToLog, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    // --- Profile & Directory Streams ---

    fun observeProfile(uid: String): Flow<UserProfile?> = flow {
        if (uid.isBlank() || auth.currentUser?.uid != uid) {
            emit(null)
            return@flow
        }
        val path = "users/$uid"
        emitAll(
            db.collection("users").document(uid)
                .snapshots()
                .map { snapshot ->
                    if (!snapshot.exists()) null
                    else snapshot.toObject(UserProfile::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val exceptionToLog = firestoreError ?: (error as? Exception)
                    if (exceptionToLog != null && auth.currentUser?.uid == uid) {
                        handleFirestoreError(exceptionToLog, OperationType.GET, path)
                    }
                    throw error
                }
        )
    }

    fun observePublicProfiles(uid: String): Flow<List<PublicProfile>> =
        db.collection("public_profiles")
            .whereIn("role", listOf("musteri", "tasiyici", "surucu", "admin"))
            .observeCollection(uid, "public_profiles", PublicProfile::class.java)

    fun observeAllUsersAdmin(uid: String): Flow<List<UserProfile>> =
        db.collection("users")
            .observeCollection(uid, "users", UserProfile::class.java)

    // --- Load Requests ---

    fun observeOpenLoads(uid: String): Flow<List<LoadRequest>> =
        db.collection("load_requests")
            .whereEqualTo("status", "open")
            .observeCollection(uid, "load_requests", LoadRequest::class.java)

    fun observeCustomerLoads(uid: String): Flow<List<LoadRequest>> =
        db.collection("load_requests")
            .whereEqualTo("customerId", uid)
            .observeCollection(uid, "load_requests", LoadRequest::class.java)

    fun observeCarrierLoads(uid: String): Flow<List<LoadRequest>> =
        db.collection("load_requests")
            .whereEqualTo("assignedCarrierId", uid)
            .observeCollection(uid, "load_requests", LoadRequest::class.java)

    fun observeDriverLoads(uid: String, email: String?): Flow<List<LoadRequest>> {
        val byUid = db.collection("load_requests")
            .whereEqualTo("assignedDriverUserId", uid)
            .observeCollection(uid, "load_requests", LoadRequest::class.java)
        val cleanEmail = email?.trim()?.lowercase()?.takeIf { it.isNotBlank() }
        return if (cleanEmail == null) {
            byUid
        } else {
            val byEmail = db.collection("load_requests")
                .whereEqualTo("assignedDriverEmail", cleanEmail)
                .observeCollection(uid, "load_requests", LoadRequest::class.java)
                .catch { emit(emptyList()) }
            kotlinx.coroutines.flow.combine(byUid, byEmail) { a, b ->
                (a + b).distinctBy { it.id }
            }
        }
    }

    fun observeAllLoadsAdmin(uid: String): Flow<List<LoadRequest>> =
        db.collection("load_requests")
            .observeCollection(uid, "load_requests", LoadRequest::class.java)

    fun observeLoad(id: String, uid: String): Flow<LoadRequest?> = flow {
        if (id.isBlank() || uid.isBlank() || auth.currentUser?.uid != uid) {
            emit(null)
            return@flow
        }
        val path = "load_requests/$id"
        emitAll(
            db.collection("load_requests").document(id)
                .snapshots()
                .map { snapshot ->
                    if (!snapshot.exists()) null
                    else snapshot.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val exceptionToLog = firestoreError ?: (error as? Exception)
                    if (exceptionToLog != null && auth.currentUser?.uid == uid) {
                        handleFirestoreError(exceptionToLog, OperationType.GET, path)
                    }
                    throw error
                }
        )
    }

    // --- Offers ---

    fun observeCustomerOffers(uid: String): Flow<List<Offer>> =
        db.collection("offers")
            .whereEqualTo("customerId", uid)
            .observeCollection(uid, "offers", Offer::class.java)

    fun observeCarrierOffers(uid: String): Flow<List<Offer>> =
        db.collection("offers")
            .whereEqualTo("carrierId", uid)
            .observeCollection(uid, "offers", Offer::class.java)

    fun observeAllOffersAdmin(uid: String): Flow<List<Offer>> =
        db.collection("offers")
            .observeCollection(uid, "offers", Offer::class.java)

    // --- Contracts ---

    fun observeCustomerContracts(uid: String): Flow<List<Contract>> =
        db.collection("contracts")
            .whereEqualTo("customerId", uid)
            .observeCollection(uid, "contracts", Contract::class.java)

    fun observeCarrierContracts(uid: String): Flow<List<Contract>> =
        db.collection("contracts")
            .whereEqualTo("carrierId", uid)
            .observeCollection(uid, "contracts", Contract::class.java)

    fun observeAllContractsAdmin(uid: String): Flow<List<Contract>> =
        db.collection("contracts")
            .observeCollection(uid, "contracts", Contract::class.java)

    // --- Fleet & Assignments ---

    fun observeVehiclesByCarrier(carrierId: String): Flow<List<Vehicle>> =
        db.collection("vehicles")
            .whereEqualTo("carrierId", carrierId)
            .observeCollection(carrierId, "vehicles", Vehicle::class.java)

    fun observeAllVehiclesAdmin(uid: String): Flow<List<Vehicle>> =
        db.collection("vehicles")
            .observeCollection(uid, "vehicles", Vehicle::class.java)

    fun observeDriversByCarrier(carrierId: String): Flow<List<Driver>> =
        db.collection("drivers")
            .whereEqualTo("carrierId", carrierId)
            .observeCollection(carrierId, "drivers", Driver::class.java)

    fun observeAllDriversAdmin(uid: String): Flow<List<Driver>> =
        db.collection("drivers")
            .observeCollection(uid, "drivers", Driver::class.java)

    fun observeAssignmentsByCarrier(carrierId: String): Flow<List<Assignment>> =
        db.collection("assignments")
            .whereEqualTo("carrierId", carrierId)
            .observeCollection(carrierId, "assignments", Assignment::class.java)

    fun observeDriverAssignments(uid: String, email: String?): Flow<List<Assignment>> {
        val byUid = db.collection("assignments")
            .whereEqualTo("driverUserId", uid)
            .observeCollection(uid, "assignments", Assignment::class.java)
        val cleanEmail = email?.trim()?.lowercase()?.takeIf { it.isNotBlank() }
        val combined = if (cleanEmail == null) {
            byUid
        } else {
            val byEmail = db.collection("assignments")
                .whereEqualTo("driverEmail", cleanEmail)
                .observeCollection(uid, "assignments", Assignment::class.java)
                .catch { emit(emptyList()) }
            kotlinx.coroutines.flow.combine(byUid, byEmail) { a, b ->
                (a + b).distinctBy { it.id }
            }
        }
        return combined.map { list ->
            list.sortedByDescending { it.updatedAt.toEpochMillis(it.createdAt.toEpochMillis()) }
        }
    }

    // --- Live Locations ---

    fun observeCustomerLiveLocations(uid: String): Flow<List<LiveLocation>> =
        db.collection("live_locations")
            .whereArrayContains("activeCustomerIds", uid)
            .observeCollection(uid, "live_locations", LiveLocation::class.java)

    fun observeCarrierLiveLocation(carrierId: String): Flow<List<LiveLocation>> =
        db.collection("live_locations")
            .whereEqualTo("carrierId", carrierId)
            .observeCollection(carrierId, "live_locations", LiveLocation::class.java)

    fun observeCarrierFleetLiveLocations(carrierId: String): Flow<List<LiveLocation>> {
        val direct = observeCarrierLiveLocation(carrierId)
        val fleet = db.collection("live_locations")
            .whereArrayContains("activeFleetCarrierIds", carrierId)
            .observeCollection(carrierId, "live_locations", LiveLocation::class.java)
            .catch { emit(emptyList()) }
        return kotlinx.coroutines.flow.combine(direct, fleet) { a, b ->
            (a + b).distinctBy { it.id }
        }
    }

    fun observeDriverLiveLocations(driverUid: String): Flow<List<LiveLocation>> =
        db.collection("live_locations")
            .whereEqualTo("driverUserId", driverUid)
            .observeCollection(driverUid, "live_locations", LiveLocation::class.java)

    fun observeAllLiveLocationsAdmin(uid: String): Flow<List<LiveLocation>> =
        db.collection("live_locations")
            .observeCollection(uid, "live_locations", LiveLocation::class.java)

    // --- Job Chat & Notifications ---

    fun observeJobMessages(requestId: String, uid: String, isAdmin: Boolean): Flow<List<JobMessage>> {
        val colRef = db.collection("load_requests").document(requestId).collection("messages")
        val query = if (isAdmin) colRef else colRef.whereArrayContains("participantIds", uid)
        return query.observeCollection(uid, "load_requests/$requestId/messages", JobMessage::class.java)
            .map { list -> list.sortedBy { it.createdAt?.toDate()?.time ?: Long.MAX_VALUE } }
    }

    fun observeNotifications(uid: String): Flow<List<UserNotification>> =
        db.collection("users").document(uid).collection("notifications")
            .observeCollection(uid, "users/$uid/notifications", UserNotification::class.java)
            .map { list -> list.sortedByDescending { it.createdAt?.toDate()?.time ?: 0L } }

    // --- Admin Streams ---

    fun observeAllInvoicesAdmin(uid: String): Flow<List<Invoice>> =
        db.collection("invoices")
            .observeCollection(uid, "invoices", Invoice::class.java)
            .map { list -> list.sortedByDescending { it.issuedAt?.toDate()?.time ?: 0L } }

    fun observeAllLedgerAdmin(uid: String): Flow<List<AdminLedger>> =
        db.collection("admin_ledger")
            .observeCollection(uid, "admin_ledger", AdminLedger::class.java)
            .map { list -> list.sortedByDescending { it.createdAt?.toDate()?.time ?: 0L } }

    fun observeAllLeadsAdmin(uid: String): Flow<List<Lead>> =
        db.collection("leads")
            .observeCollection(uid, "leads", Lead::class.java)
            .map { list -> list.sortedByDescending { it.createdAt?.toDate()?.time ?: 0L } }

    fun observeRoleAuditLogAdmin(uid: String): Flow<List<RoleAudit>> =
        db.collection("role_audit_log")
            .observeCollection(uid, "role_audit_log", RoleAudit::class.java)
            .map { list -> list.sortedByDescending { it.changedAt?.toDate()?.time ?: 0L } }

    // --- Onboarding & Profile Mutations ---

    suspend fun completeOnboarding(
        fullName: String,
        phone: String?,
        companyName: String?,
        role: String
    ): Result<Unit> {
        var logPath = "users"
        return try {
            val en = isEn()
            val user = auth.currentUser ?: error(if (en) "Google session not found." else "Google oturumu bulunamadı.")
            val uid = user.uid
            val email = user.email?.takeIf { it.isNotBlank() }
                ?: error(if (en) "Email address not found on Google account." else "Google hesabında e-posta bilgisi bulunamadı.")
            val trimmedName = fullName.trim()
            require(trimmedName.length in 2..100) {
                if (en) "Full name must be between 2 and 100 characters." else "Ad Soyad 2-100 karakter arasında olmalıdır."
            }
            val allowedRole = when {
                role == "admin" && user.isVerifiedAdmin() -> "admin"
                role in listOf("musteri", "tasiyici", "surucu") -> role
                else -> "musteri"
            }

            logPath = "users/$uid"
            val cleanPhone = phone?.trim()?.takeIf { it.isNotEmpty() }?.take(40)
            val cleanCompany = companyName?.trim()?.takeIf { it.isNotEmpty() }?.take(140)

            val batch = db.batch()
            val userPayload = mapOf(
                "userId" to uid,
                "email" to email,
                "role" to allowedRole,
                "fullName" to trimmedName,
                "phone" to cleanPhone,
                "companyName" to cleanCompany,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            batch.set(db.collection("users").document(uid), userPayload)

            val publicPayload = mapOf(
                "userId" to uid,
                "displayName" to trimmedName,
                "companyName" to cleanCompany,
                "role" to allowedRole,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            batch.set(db.collection("public_profiles").document(uid), publicPayload)

            val auditRef = db.collection("role_audit_log").document()
            batch.set(
                auditRef,
                mapOf(
                    "userId" to uid,
                    "userName" to trimmedName,
                    "action" to "GRANT",
                    "role" to allowedRole,
                    "changedBy" to uid,
                    "changedAt" to FieldValue.serverTimestamp(),
                    "createdAt" to FieldValue.serverTimestamp()
                )
            )

            if (allowedRole == "admin" && user.isVerifiedAdmin()) {
                batch.set(
                    db.collection("admins").document(uid),
                    mapOf(
                        "userId" to uid,
                        "email" to email,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                )
            }

            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, logPath)
            Result.failure(e)
        }
    }

    suspend fun updateProfile(
        userId: String,
        fullName: String,
        phone: String?,
        companyName: String?,
        taxNo: String?,
        taxOffice: String?,
        address: String?
    ): Result<Unit> {
        val path = "users/$userId"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == userId || auth.currentUser.isVerifiedAdmin()) {
                if (en) "Unauthorized profile update." else "Yetkisiz profil güncellemesi."
            }
            val cleanName = fullName.trim()
            require(cleanName.length in 2..100) {
                if (en) "Full name must be at least 2 characters." else "Ad Soyad en az 2 karakter olmalıdır."
            }

            val cleanCompany = companyName?.trim()?.takeIf { it.isNotEmpty() }?.take(140)
            val batch = db.batch()
            batch.update(
                db.collection("users").document(userId),
                mapOf(
                    "fullName" to cleanName,
                    "phone" to (phone?.trim()?.takeIf { it.isNotEmpty() }?.take(40) ?: FieldValue.delete()),
                    "companyName" to (cleanCompany ?: FieldValue.delete()),
                    "taxNo" to (taxNo?.trim()?.takeIf { it.isNotEmpty() }?.take(40) ?: FieldValue.delete()),
                    "taxOffice" to (taxOffice?.trim()?.takeIf { it.isNotEmpty() }?.take(120) ?: FieldValue.delete()),
                    "address" to (address?.trim()?.takeIf { it.isNotEmpty() }?.take(300) ?: FieldValue.delete()),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
            batch.update(
                db.collection("public_profiles").document(userId),
                mapOf(
                    "displayName" to cleanName,
                    "companyName" to (cleanCompany ?: FieldValue.delete()),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- Load Creation ---

    suspend fun createLoadRequest(
        customerId: String,
        customerNameFallback: String,
        title: String,
        description: String?,
        weightKg: Double,
        lengthCm: Double?,
        widthCm: Double?,
        heightCm: Double?,
        vehicleType: String,
        pickupAddress: String,
        deliveryAddress: String
    ): Result<String> {
        var path = "load_requests"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == customerId) { if (en) "User identity could not be verified." else "Kullanıcı kimliği doğrulanamadı." }
            val cleanTitle = title.trim()
            val cleanPickup = pickupAddress.trim()
            val cleanDelivery = deliveryAddress.trim()
            require(cleanTitle.length >= 3) { if (en) "Listing title must be at least 3 characters." else "İlan başlığı en az 3 karakter olmalıdır." }
            require(weightKg > 0) { if (en) "Weight must be greater than 0." else "Ağırlık 0'dan büyük olmalıdır." }
            require(cleanPickup.length >= 3 && cleanDelivery.length >= 3) {
                if (en) "Pickup and delivery addresses must be at least 3 characters."
                else "Çıkış ve varış adresleri en az 3 karakter olmalıdır."
            }

            val userDoc = db.collection("users").document(uid).get().await()
            val customerName = userDoc.getString("fullName")?.takeIf { it.isNotBlank() }
                ?: customerNameFallback.takeIf { it.isNotBlank() }
                ?: (if (en) "Customer" else "Müşteri")

            val (pLat, pLng) = GeoUtils.resolveCoordinates(cleanPickup)
            val (dLat, dLng) = GeoUtils.resolveCoordinates(cleanDelivery)

            val docRef = db.collection("load_requests").document()
            path = docRef.path

            val payload = mapOf(
                "customerId" to uid,
                "customerName" to customerName,
                "title" to cleanTitle.take(200),
                "description" to description?.trim()?.takeIf { it.isNotEmpty() }?.take(2000),
                "weightKg" to weightKg,
                "lengthCm" to lengthCm?.takeIf { it >= 0 },
                "widthCm" to widthCm?.takeIf { it >= 0 },
                "heightCm" to heightCm?.takeIf { it >= 0 },
                "vehicleType" to vehicleType,
                "pickupAddress" to cleanPickup.take(300),
                "deliveryAddress" to cleanDelivery.take(300),
                "pickupLat" to pLat,
                "pickupLng" to pLng,
                "deliveryLat" to dLat,
                "deliveryLng" to dLng,
                "status" to "open",
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }

            docRef.set(payload).await()
            Result.success(docRef.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    // --- Offers ---

    suspend fun submitOrUpdateOffer(
        requestId: String,
        carrierId: String,
        carrierNameFallback: String,
        price: Double,
        message: String?,
        vehicleId: String? = null,
        vehiclePlate: String? = null,
        vehicleBrandModel: String? = null
    ): Result<Unit> {
        var path = "offers"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == carrierId) { if (en) "Carrier session could not be verified." else "Taşıyıcı oturumu doğrulanamadı." }
            require(price > 0) { if (en) "Offer amount must be greater than 0." else "Teklif tutarı 0'dan büyük olmalıdır." }

            val loadSnap = db.collection("load_requests").document(requestId).get().await()
            if (!loadSnap.exists()) {
                return Result.failure(IllegalArgumentException(if (en) "Listing not found" else "İlan bulunamadı"))
            }
            val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Could not read listing" else "İlan okunamadı"))
            if (load.status != "open") {
                return Result.failure(IllegalStateException(if (en) "This listing is closed for offers" else "Bu ilan teklife kapalı"))
            }

            val carrierSnap = db.collection("users").document(uid).get().await()
            val carrierName = carrierSnap.getString("fullName")?.takeIf { it.isNotBlank() }
                ?: carrierNameFallback.takeIf { it.isNotBlank() }
                ?: (if (en) "Carrier" else "Taşıyıcı")

            var resolvedVehicleId = vehicleId?.takeIf { it.isNotBlank() }
            var resolvedPlate = vehiclePlate?.trim()?.takeIf { it.isNotEmpty() }?.take(30)
            var resolvedBrand = vehicleBrandModel?.trim()?.takeIf { it.isNotEmpty() }?.take(100)
            if (resolvedVehicleId == null) {
                val myVehicles = db.collection("vehicles")
                    .whereEqualTo("carrierId", uid)
                    .limit(2)
                    .get()
                    .await()
                if (myVehicles.size() == 1) {
                    val onlyVehicle = myVehicles.documents.first()
                    resolvedVehicleId = onlyVehicle.id
                    resolvedPlate = onlyVehicle.getString("plate")?.take(30)
                    resolvedBrand = onlyVehicle.getString("brandModel")?.take(100)
                }
            }

            val existingSnap = db.collection("offers")
                .whereEqualTo("requestId", requestId)
                .whereEqualTo("carrierId", uid)
                .get()
                .await()
            val pendingDoc = existingSnap.documents.firstOrNull { it.getString("status") == "pending" }

            val cleanMsg = message?.trim()?.takeIf { it.isNotEmpty() }?.take(1000)
            val batch = db.batch()
            val isNew: Boolean

            if (pendingDoc != null) {
                isNew = false
                path = pendingDoc.reference.path
                val updateMap = mutableMapOf<String, Any>(
                    "price" to price,
                    "status" to "pending",
                    "vehicleId" to (resolvedVehicleId ?: FieldValue.delete()),
                    "vehiclePlate" to (resolvedPlate ?: FieldValue.delete()),
                    "vehicleBrandModel" to (resolvedBrand ?: FieldValue.delete()),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                if (cleanMsg != null) {
                    updateMap["message"] = cleanMsg
                }
                batch.update(pendingDoc.reference, updateMap)
            } else {
                isNew = true
                val newOfferRef = db.collection("offers").document()
                path = newOfferRef.path
                val payload = mapOf(
                    "requestId" to requestId,
                    "customerId" to load.customerId,
                    "carrierId" to uid,
                    "carrierName" to carrierName,
                    "vehicleId" to resolvedVehicleId,
                    "vehiclePlate" to resolvedPlate,
                    "vehicleBrandModel" to resolvedBrand,
                    "price" to price,
                    "message" to cleanMsg,
                    "status" to "pending",
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                batch.set(newOfferRef, payload)
            }

            val vehicleSuffix = resolvedPlate?.let { if (en) " · Vehicle: $it" else " · Araç: $it" } ?: ""
            val notifRef = db.collection("users").document(load.customerId)
                .collection("notifications").document()
            batch.set(
                notifRef,
                mapOf(
                    "userId" to load.customerId,
                    "senderId" to uid,
                    "title" to if (isNew) {
                        if (en) "New Offer Received" else "Yeni Teklif Geldi"
                    } else {
                        if (en) "Offer Updated" else "Teklif Güncellendi"
                    },
                    "body" to "$carrierName · ${GeoUtils.formatCurrencyTry(price, LanguageStore.current)}$vehicleSuffix (${load.title})",
                    "linkRoute" to "pazarlik/$requestId",
                    "read" to false,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )

            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun withdrawOffer(offerId: String): Result<Unit> {
        val path = "offers/$offerId"
        return try {
            requireUserId()
            db.collection("offers").document(offerId)
                .update(
                    mapOf(
                        "status" to "withdrawn",
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                .await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateOfferStatus(offerId: String, newStatus: String): Result<Unit> {
        var path = "offers/$offerId"
        return try {
            val uid = requireUserId()
            val en = isEn()
            val offerSnap = db.collection("offers").document(offerId).get().await()
            val offer = offerSnap.toObject(Offer::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Offer not found" else "Teklif bulunamadı"))
            val loadSnap = db.collection("load_requests").document(offer.requestId).get().await()
            val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Listing not found" else "İlan bulunamadı"))

            if (newStatus == "accepted") {
                val customerOffers = db.collection("offers")
                    .whereEqualTo("requestId", offer.requestId)
                    .whereEqualTo("customerId", uid)
                    .get()
                    .await()

                val existingContract = db.collection("contracts")
                    .whereEqualTo("requestId", load.id)
                    .whereEqualTo("customerId", uid)
                    .limit(1)
                    .get()
                    .await()

                val batch = db.batch()
                customerOffers.documents.forEach { doc ->
                    val status = doc.getString("status")
                    if (doc.id == offerId) {
                        batch.update(
                            doc.reference,
                            mapOf("status" to "accepted", "updatedAt" to FieldValue.serverTimestamp())
                        )
                    } else if (status == "pending") {
                        batch.update(
                            doc.reference,
                            mapOf("status" to "rejected", "updatedAt" to FieldValue.serverTimestamp())
                        )
                    }
                }

                path = "load_requests/${load.id}"
                val loadUpdateMap = mutableMapOf<String, Any>(
                    "status" to "assigned",
                    "assignedCarrierId" to offer.carrierId,
                    "assignedCarrierName" to offer.carrierName,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                if (!offer.vehicleId.isNullOrBlank()) {
                    loadUpdateMap["assignedVehicleId"] = offer.vehicleId
                }
                if (!offer.vehiclePlate.isNullOrBlank()) {
                    loadUpdateMap["assignedVehiclePlate"] = offer.vehiclePlate
                }
                if (!offer.vehicleBrandModel.isNullOrBlank()) {
                    loadUpdateMap["assignedVehicleBrandModel"] = offer.vehicleBrandModel
                }
                batch.update(db.collection("load_requests").document(load.id), loadUpdateMap)

                // Automatically create assignment when offer includes a vehicle (single-vehicle or pre-selected vehicle)
                if (!offer.vehicleId.isNullOrBlank()) {
                    val autoAssignPayload = mapOf(
                        "requestId" to load.id,
                        "carrierId" to offer.carrierId,
                        "carrierName" to offer.carrierName,
                        "customerId" to uid,
                        "customerName" to load.customerName,
                        "vehicleId" to offer.vehicleId,
                        "vehiclePlate" to offer.vehiclePlate,
                        "vehicleBrandModel" to offer.vehicleBrandModel,
                        "loadTitle" to load.title,
                        "pickupAddress" to load.pickupAddress,
                        "deliveryAddress" to load.deliveryAddress,
                        "pickupLat" to load.pickupLat,
                        "pickupLng" to load.pickupLng,
                        "deliveryLat" to load.deliveryLat,
                        "deliveryLng" to load.deliveryLng,
                        "weightKg" to load.weightKg,
                        "vehicleType" to load.vehicleType,
                        "status" to "auto_assigned",
                        "autoAssigned" to true,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    ).filterValues { it != null }
                    batch.set(db.collection("assignments").document(load.id), autoAssignPayload)
                }

                if (existingContract.isEmpty) {
                    val contractRef = db.collection("contracts").document(load.id)
                    batch.set(
                        contractRef,
                        mapOf(
                            "requestId" to load.id,
                            "offerId" to offerId,
                            "customerId" to load.customerId,
                            "carrierId" to offer.carrierId,
                            "price" to offer.price,
                            "content" to LogisticsConstants.buildContractText(
                                title = load.title,
                                pickup = load.pickupAddress,
                                delivery = load.deliveryAddress,
                                customerName = load.customerName,
                                carrierName = offer.carrierName,
                                price = offer.price,
                                lang = LanguageStore.current
                            ),
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }

                val en = isEn()
                val notifBody = if (!offer.vehiclePlate.isNullOrBlank()) {
                    if (en) "${load.title} approved · Auto-assigned to vehicle ${offer.vehiclePlate}."
                    else "${load.title} onaylandı · ${offer.vehiclePlate} aracına otomatik iş ataması yapıldı."
                } else {
                    if (en) "Contract created for ${load.title}."
                    else "${load.title} için sözleşme oluşturuldu."
                }
                val notifRef = db.collection("users").document(offer.carrierId)
                    .collection("notifications").document()
                batch.set(
                    notifRef,
                    mapOf(
                        "userId" to offer.carrierId,
                        "senderId" to uid,
                        "title" to if (en) "Your Offer Was Accepted!" else "Teklifiniz Kabul Edildi!",
                        "body" to notifBody,
                        "linkRoute" to "sozlesmeler/${load.id}",
                        "read" to false,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )

                batch.commit().await()
            } else {
                db.collection("offers").document(offerId)
                    .update(
                        mapOf(
                            "status" to newStatus,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                    .await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- Contracts ---

    suspend fun approveContract(requestId: String, userId: String): Result<Unit> {
        var path = "contracts/$requestId"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == userId) { if (en) "User identity could not be verified." else "Kullanıcı kimliği doğrulanamadı." }

            val custSnap = db.collection("contracts")
                .whereEqualTo("requestId", requestId)
                .whereEqualTo("customerId", uid)
                .limit(1)
                .get()
                .await()
            val carSnap = if (custSnap.isEmpty) {
                db.collection("contracts")
                    .whereEqualTo("requestId", requestId)
                    .whereEqualTo("carrierId", uid)
                    .limit(1)
                    .get()
                    .await()
            } else null

            val contractDoc = custSnap.documents.firstOrNull()
                ?: carSnap?.documents?.firstOrNull()
                ?: return Result.failure(IllegalArgumentException(if (en) "Contract not found" else "Sözleşme bulunamadı"))

            path = contractDoc.reference.path
            val contract = contractDoc.toObject(Contract::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Could not read contract" else "Sözleşme okunamadı"))

            if (contract.fullySignedAt != null) {
                return Result.failure(IllegalStateException(if (en) "This contract is already fully signed" else "Bu sözleşme zaten tamamen imzalandı"))
            }

            val updates = mutableMapOf<String, Any>(
                "updatedAt" to FieldValue.serverTimestamp()
            )
            when (uid) {
                contract.customerId -> {
                    if (contract.customerApprovedAt != null) {
                        return Result.failure(IllegalStateException(if (en) "Customer approval already recorded" else "Müşteri onayı zaten verildi"))
                    }
                    updates["customerApprovedAt"] = FieldValue.serverTimestamp()
                    if (contract.carrierApprovedAt != null) {
                        updates["fullySignedAt"] = FieldValue.serverTimestamp()
                    }
                }
                contract.carrierId -> {
                    if (contract.carrierApprovedAt != null) {
                        return Result.failure(IllegalStateException(if (en) "Carrier approval already recorded" else "Taşıyıcı onayı zaten verildi"))
                    }
                    updates["carrierApprovedAt"] = FieldValue.serverTimestamp()
                    if (contract.customerApprovedAt != null) {
                        updates["fullySignedAt"] = FieldValue.serverTimestamp()
                    }
                }
                else -> return Result.failure(IllegalStateException(if (en) "You do not have permission to approve this contract" else "Bu sözleşmeyi onaylama yetkiniz yok"))
            }

            val batch = db.batch()
            batch.update(contractDoc.reference, updates)

            // If carrier has a single saved vehicle and the load hasn't been attached to a vehicle yet, auto-assign it on confirmation
            if (uid == contract.carrierId) {
                val loadSnap = db.collection("load_requests").document(requestId).get().await()
                val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                if (load != null && load.assignedVehicleId.isNullOrBlank()) {
                    val myVehicles = db.collection("vehicles")
                        .whereEqualTo("carrierId", uid)
                        .limit(2)
                        .get()
                        .await()
                    if (myVehicles.size() == 1) {
                        val vDoc = myVehicles.documents.first()
                        val vPlate = vDoc.getString("plate")?.take(30)
                        val vBrand = vDoc.getString("brandModel")?.take(100)
                        val vCap = (vDoc.get("loadCapacityKg") as? Number)?.toDouble()
                        val loadUpdates = mutableMapOf<String, Any>(
                            "assignedVehicleId" to vDoc.id,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                        if (!vPlate.isNullOrBlank()) loadUpdates["assignedVehiclePlate"] = vPlate
                        if (!vBrand.isNullOrBlank()) loadUpdates["assignedVehicleBrandModel"] = vBrand
                        batch.update(loadSnap.reference, loadUpdates)

                        val existingAssign = db.collection("assignments")
                            .whereEqualTo("requestId", requestId)
                            .whereEqualTo("carrierId", uid)
                            .limit(1)
                            .get()
                            .await()
                        if (existingAssign.isEmpty) {
                            val assignPayload = mapOf(
                                "requestId" to requestId,
                                "carrierId" to uid,
                                "carrierName" to load.assignedCarrierName,
                                "customerId" to load.customerId,
                                "customerName" to load.customerName,
                                "vehicleId" to vDoc.id,
                                "vehiclePlate" to vPlate,
                                "vehicleBrandModel" to vBrand,
                                "vehicleCapacityKg" to vCap,
                                "loadTitle" to load.title,
                                "pickupAddress" to load.pickupAddress,
                                "deliveryAddress" to load.deliveryAddress,
                                "pickupLat" to load.pickupLat,
                                "pickupLng" to load.pickupLng,
                                "deliveryLat" to load.deliveryLat,
                                "deliveryLng" to load.deliveryLng,
                                "weightKg" to load.weightKg,
                                "vehicleType" to load.vehicleType,
                                "status" to "auto_assigned",
                                "autoAssigned" to true,
                                "createdAt" to FieldValue.serverTimestamp(),
                                "updatedAt" to FieldValue.serverTimestamp()
                            ).filterValues { it != null }
                            batch.set(db.collection("assignments").document(requestId), assignPayload)
                        }
                    }
                }
            }

            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    fun exportContractPdf(context: Context, contract: Contract): Uri {
        val doc = PdfDocument()
        val pageWidth = 595
        val pageHeight = 842
        val margin = 44f
        val paint = Paint().apply {
            textSize = 11f
            isAntiAlias = true
        }
        val titlePaint = Paint().apply {
            textSize = 14f
            isFakeBoldText = true
            isAntiAlias = true
        }
        var pageNum = 1
        var page = doc.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create())
        var y = margin + 16f

        val lang = LanguageStore.current
        val en = lang == AppLanguage.EN
        val pendingText = if (en) "Pending" else "Beklemede"
        val notSignedText = if (en) "Signature not yet complete" else "İmza tamamlanmadı"
        val lines = contract.content.lines() + listOf(
            "",
            if (en) "--- DIGITAL APPROVAL RECORDS ---" else "--- DİJİTAL ONAY KAYITLARI ---",
            "${if (en) "Contract Fee" else "Sözleşme Bedeli"}: ${GeoUtils.formatCurrencyTry(contract.price, lang)}",
            "${if (en) "Customer Approval" else "Müşteri Onayı"}: ${contract.customerApprovedAt?.let { GeoUtils.formatDateTime(it.toEpochMillis(), lang) } ?: pendingText}",
            "${if (en) "Carrier Approval" else "Taşıyıcı Onayı"}: ${contract.carrierApprovedAt?.let { GeoUtils.formatDateTime(it.toEpochMillis(), lang) } ?: pendingText}",
            "${if (en) "Effective Date" else "Yürürlük Tarihi"}: ${contract.fullySignedAt?.let { GeoUtils.formatDateTime(it.toEpochMillis(), lang) } ?: notSignedText}"
        )

        lines.forEachIndexed { idx, line ->
            if (y > pageHeight - margin) {
                doc.finishPage(page)
                pageNum++
                page = doc.startPage(PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create())
                y = margin + 16f
            }
            val p = if (idx == 0) titlePaint else paint
            page.canvas.drawText(line, margin, y, p)
            y += 18f
        }
        doc.finishPage(page)

        val dir = File(context.cacheDir, "contracts").apply { mkdirs() }
        val filePrefix = if (en) "contract" else "sozlesme"
        val file = File(dir, "$filePrefix-${GeoUtils.shortId(contract.requestId)}.pdf")
        FileOutputStream(file).use { out -> doc.writeTo(out) }
        doc.close()
        return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    }

    // --- Carrier Fleet & Assignments ---

    suspend fun saveVehicle(
        id: String?,
        carrierId: String,
        plate: String,
        brandModel: String?,
        lengthCm: Double?,
        widthCm: Double?,
        heightCm: Double?,
        capacityKg: Double?
    ): Result<Unit> {
        var path = "vehicles"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == carrierId) { if (en) "Carrier session could not be verified." else "Taşıyıcı oturumu doğrulanamadı." }
            val cleanPlate = plate.trim().uppercase()
            require(cleanPlate.length in 2..30) {
                if (en) "License plate must be between 2 and 30 characters." else "Plaka 2-30 karakter arasında olmalıdır."
            }
            val cleanBrand = brandModel?.trim()?.takeIf { it.isNotEmpty() }?.take(100)

            if (id.isNullOrBlank()) {
                val docRef = db.collection("vehicles").document()
                path = docRef.path
                val payload = mapOf(
                    "carrierId" to uid,
                    "plate" to cleanPlate,
                    "brandModel" to cleanBrand,
                    "loadLengthCm" to lengthCm?.takeIf { it >= 0 },
                    "loadWidthCm" to widthCm?.takeIf { it >= 0 },
                    "loadHeightCm" to heightCm?.takeIf { it >= 0 },
                    "loadCapacityKg" to capacityKg?.takeIf { it >= 0 },
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                docRef.set(payload).await()
            } else {
                path = "vehicles/$id"
                db.collection("vehicles").document(id).update(
                    mapOf(
                        "plate" to cleanPlate,
                        "brandModel" to (cleanBrand ?: FieldValue.delete()),
                        "loadLengthCm" to (lengthCm?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "loadWidthCm" to (widthCm?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "loadHeightCm" to (heightCm?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "loadCapacityKg" to (capacityKg?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, if (id == null) OperationType.CREATE else OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun deleteVehicle(id: String): Result<Unit> {
        val path = "vehicles/$id"
        return try {
            requireUserId()
            db.collection("vehicles").document(id).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    suspend fun saveDriver(
        id: String?,
        carrierId: String,
        vehicleId: String?,
        fullName: String,
        phone: String?,
        licenseNo: String?,
        licenseImageUri: String?,
        driverUserId: String? = null,
        driverEmail: String? = null
    ): Result<Unit> {
        var path = "drivers"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == carrierId) { if (en) "Carrier session could not be verified." else "Taşıyıcı oturumu doğrulanamadı." }
            val cleanName = fullName.trim()
            require(cleanName.length in 2..120) {
                if (en) "Driver name must be at least 2 characters." else "Sürücü adı en az 2 karakter olmalıdır."
            }

            val cleanVehicleId = vehicleId?.takeIf { it.isNotBlank() }
            val cleanDriverUserId = driverUserId?.trim()?.takeIf { it.isNotEmpty() }?.take(128)
            val cleanDriverEmail = driverEmail?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }?.take(200)
            val cleanPhone = phone?.trim()?.takeIf { it.isNotEmpty() }?.take(40)
            val cleanLicense = licenseNo?.trim()?.takeIf { it.isNotEmpty() }?.take(50)
            val cleanUri = licenseImageUri?.takeIf { it.isNotBlank() }?.take(1000)

            if (id.isNullOrBlank()) {
                val docRef = db.collection("drivers").document()
                path = docRef.path
                val payload = mapOf(
                    "carrierId" to uid,
                    "vehicleId" to cleanVehicleId,
                    "driverUserId" to cleanDriverUserId,
                    "driverEmail" to cleanDriverEmail,
                    "fullName" to cleanName,
                    "phone" to cleanPhone,
                    "licenseNo" to cleanLicense,
                    "licenseImageUri" to cleanUri,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                docRef.set(payload).await()
            } else {
                path = "drivers/$id"
                db.collection("drivers").document(id).update(
                    mapOf(
                        "vehicleId" to (cleanVehicleId ?: FieldValue.delete()),
                        "driverUserId" to (cleanDriverUserId ?: FieldValue.delete()),
                        "driverEmail" to (cleanDriverEmail ?: FieldValue.delete()),
                        "fullName" to cleanName,
                        "phone" to (cleanPhone ?: FieldValue.delete()),
                        "licenseNo" to (cleanLicense ?: FieldValue.delete()),
                        "licenseImageUri" to (cleanUri ?: FieldValue.delete()),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, if (id == null) OperationType.CREATE else OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun deleteDriver(id: String): Result<Unit> {
        val path = "drivers/$id"
        return try {
            requireUserId()
            db.collection("drivers").document(id).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    suspend fun assignToTask(
        requestId: String,
        carrierId: String,
        vehicleId: String?,
        driverId: String?
    ): Result<Unit> {
        var path = "assignments"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == carrierId) { if (en) "Carrier session could not be verified." else "Taşıyıcı oturumu doğrulanamadı." }

            val cleanVehicleId = vehicleId?.takeIf { it.isNotBlank() }
            val cleanDriverId = driverId?.takeIf { it.isNotBlank() }

            val loadSnap = db.collection("load_requests").document(requestId).get().await()
            val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Job not found" else "Görev bulunamadı"))

            val carrierSnap = db.collection("users").document(uid).get().await()
            val carrierName = carrierSnap.getString("companyName")?.takeIf { it.isNotBlank() }
                ?: carrierSnap.getString("fullName")?.takeIf { it.isNotBlank() }
                ?: load.assignedCarrierName
                ?: (if (en) "Carrier" else "Taşıyıcı")

            val vehicle = if (cleanVehicleId != null) {
                db.collection("vehicles").document(cleanVehicleId).get().await()
                    .toObject(Vehicle::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
            } else null

            val driver = if (cleanDriverId != null) {
                db.collection("drivers").document(cleanDriverId).get().await()
                    .toObject(Driver::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
            } else null

            val assignStatus = if (cleanDriverId != null) "pending_driver" else "auto_assigned"
            val isAuto = cleanDriverId == null

            val existing = db.collection("assignments")
                .whereEqualTo("requestId", requestId)
                .whereEqualTo("carrierId", uid)
                .limit(1)
                .get()
                .await()

            val batch = db.batch()
            val existingDoc = existing.documents.firstOrNull()
            if (existingDoc != null) {
                path = existingDoc.reference.path
                batch.update(
                    existingDoc.reference,
                    mapOf(
                        "carrierName" to carrierName.take(120),
                        "customerId" to load.customerId,
                        "customerName" to load.customerName.take(120),
                        "vehicleId" to (cleanVehicleId ?: FieldValue.delete()),
                        "vehiclePlate" to (vehicle?.plate?.take(30) ?: FieldValue.delete()),
                        "vehicleBrandModel" to (vehicle?.brandModel?.take(100) ?: FieldValue.delete()),
                        "vehicleCapacityKg" to (vehicle?.loadCapacityKg?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "driverId" to (cleanDriverId ?: FieldValue.delete()),
                        "driverUserId" to (driver?.driverUserId?.take(128) ?: FieldValue.delete()),
                        "driverEmail" to (driver?.driverEmail?.lowercase()?.take(200) ?: FieldValue.delete()),
                        "driverName" to (driver?.fullName?.take(120) ?: FieldValue.delete()),
                        "driverPhone" to (driver?.phone?.take(40) ?: FieldValue.delete()),
                        "loadTitle" to load.title.take(200),
                        "pickupAddress" to load.pickupAddress.take(300),
                        "deliveryAddress" to load.deliveryAddress.take(300),
                        "pickupLat" to (load.pickupLat ?: FieldValue.delete()),
                        "pickupLng" to (load.pickupLng ?: FieldValue.delete()),
                        "deliveryLat" to (load.deliveryLat ?: FieldValue.delete()),
                        "deliveryLng" to (load.deliveryLng ?: FieldValue.delete()),
                        "weightKg" to (load.weightKg?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "vehicleType" to load.vehicleType,
                        "status" to assignStatus,
                        "autoAssigned" to isAuto,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            } else {
                val docRef = db.collection("assignments").document(requestId)
                path = docRef.path
                val payload = mapOf(
                    "requestId" to requestId,
                    "carrierId" to uid,
                    "carrierName" to carrierName.take(120),
                    "customerId" to load.customerId,
                    "customerName" to load.customerName.take(120),
                    "vehicleId" to cleanVehicleId,
                    "vehiclePlate" to vehicle?.plate?.take(30),
                    "vehicleBrandModel" to vehicle?.brandModel?.take(100),
                    "vehicleCapacityKg" to vehicle?.loadCapacityKg?.takeIf { it >= 0 },
                    "driverId" to cleanDriverId,
                    "driverUserId" to driver?.driverUserId?.take(128),
                    "driverEmail" to driver?.driverEmail?.lowercase()?.take(200),
                    "driverName" to driver?.fullName?.take(120),
                    "driverPhone" to driver?.phone?.take(40),
                    "loadTitle" to load.title.take(200),
                    "pickupAddress" to load.pickupAddress.take(300),
                    "deliveryAddress" to load.deliveryAddress.take(300),
                    "pickupLat" to load.pickupLat,
                    "pickupLng" to load.pickupLng,
                    "deliveryLat" to load.deliveryLat,
                    "deliveryLng" to load.deliveryLng,
                    "weightKg" to load.weightKg?.takeIf { it >= 0 },
                    "vehicleType" to load.vehicleType,
                    "status" to assignStatus,
                    "autoAssigned" to isAuto,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                batch.set(docRef, payload)
            }

            if (load.status !in listOf("completed", "cancelled")) {
                val nextStatus = if (load.status == "open") "assigned" else load.status
                batch.update(
                    loadSnap.reference,
                    mapOf(
                        "status" to nextStatus,
                        "assignedVehicleId" to (cleanVehicleId ?: FieldValue.delete()),
                        "assignedVehiclePlate" to (vehicle?.plate?.take(30) ?: FieldValue.delete()),
                        "assignedVehicleBrandModel" to (vehicle?.brandModel?.take(100) ?: FieldValue.delete()),
                        "assignedDriverId" to (cleanDriverId ?: FieldValue.delete()),
                        "assignedDriverUserId" to (driver?.driverUserId?.take(128) ?: FieldValue.delete()),
                        "assignedDriverEmail" to (driver?.driverEmail?.lowercase()?.take(200) ?: FieldValue.delete()),
                        "assignedDriverName" to (driver?.fullName?.take(120) ?: FieldValue.delete()),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }

            val targetDriverUid = driver?.driverUserId?.takeIf { it.isNotBlank() }
            if (targetDriverUid != null) {
                val plateStr = vehicle?.plate?.let { if (en) " · Vehicle: $it" else " · Araç: $it" } ?: ""
                val notifRef = db.collection("users").document(targetDriverUid)
                    .collection("notifications").document()
                batch.set(
                    notifRef,
                    mapOf(
                        "userId" to targetDriverUid,
                        "senderId" to uid,
                        "title" to if (en) "New Transport Job Assigned" else "Yeni Taşıma Görevi Atandı",
                        "body" to "${load.title} (${load.pickupAddress} → ${load.deliveryAddress})$plateStr",
                        "linkRoute" to "surucu",
                        "read" to false,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }

            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun respondDriverAssignment(
        assignmentId: String,
        requestId: String,
        accept: Boolean,
        startTransit: Boolean = true
    ): Result<Unit> {
        val path = "assignments/$assignmentId"
        return try {
            val uid = requireUserId()
            val en = isEn()
            val assignSnap = db.collection("assignments").document(assignmentId).get().await()
            val assignment = assignSnap.toObject(Assignment::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Assignment record not found" else "Atama kaydı bulunamadı"))

            val loadSnap = db.collection("load_requests").document(requestId).get().await()
            val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Listing record not found" else "İlan kaydı bulunamadı"))

            val batch = db.batch()
            if (accept) {
                val newAssignStatus = if (startTransit) "in_transit" else "accepted"
                val newLoadStatus = if (startTransit) "in_transit" else "assigned"
                batch.update(
                    assignSnap.reference,
                    mapOf(
                        "driverUserId" to uid,
                        "status" to newAssignStatus,
                        "acceptedAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                if (load.status !in listOf("completed", "cancelled")) {
                    batch.update(
                        loadSnap.reference,
                        mapOf(
                            "assignedDriverUserId" to uid,
                            "driverAcceptedAt" to FieldValue.serverTimestamp(),
                            "status" to newLoadStatus,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }

                val plateNote = assignment.vehiclePlate?.let { " · $it" } ?: ""
                val driverLabel = assignment.driverName ?: auth.currentUser?.displayName ?: (if (en) "Driver" else "Sürücü")
                val notifBody = if (en) {
                    "$driverLabel accepted the job$plateNote. Live GPS stream is active."
                } else {
                    "$driverLabel görevi kabul etti$plateNote. Canlı GPS akışı aktif."
                }

                batch.set(
                    db.collection("users").document(assignment.carrierId).collection("notifications").document(),
                    mapOf(
                        "userId" to assignment.carrierId,
                        "senderId" to uid,
                        "title" to if (en) "Driver Accepted Job" else "Sürücü Görevi Kabul Etti",
                        "body" to "${load.title}: $notifBody",
                        "linkRoute" to "takip/$requestId",
                        "read" to false,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                if (!load.customerId.isBlank()) {
                    batch.set(
                        db.collection("users").document(load.customerId).collection("notifications").document(),
                        mapOf(
                            "userId" to load.customerId,
                            "senderId" to uid,
                            "title" to if (en) "Your Vehicle Is On The Way" else "Aracınız Yola Çıktı",
                            "body" to if (en) "Live GPS tracking started for ${load.title}$plateNote." else "${load.title}$plateNote için canlı GPS takibi başladı.",
                            "linkRoute" to "takip/$requestId",
                            "read" to false,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
            } else {
                batch.update(
                    assignSnap.reference,
                    mapOf(
                        "driverUserId" to uid,
                        "status" to "rejected",
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                batch.set(
                    db.collection("users").document(assignment.carrierId).collection("notifications").document(),
                    mapOf(
                        "userId" to assignment.carrierId,
                        "senderId" to uid,
                        "title" to if (en) "Driver Declined Job" else "Sürücü Görevi Reddetti",
                        "body" to if (en) "${load.title} was declined by the driver. Please assign another driver." else "${load.title} görevi sürücü tarafından reddedildi. Lütfen başka bir sürücü atayın.",
                        "linkRoute" to "tasiyici",
                        "read" to false,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }

            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- Delivery & Invoicing ---

    suspend fun updateLoadStatus(requestId: String, status: String): Result<Unit> {
        val path = "load_requests/$requestId"
        return try {
            val uid = requireUserId()
            val en = isEn()
            val loadSnap = db.collection("load_requests").document(requestId).get().await()
            val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Job not found" else "Görev bulunamadı"))

            if (status == "completed") {
                val isCarrierOwner = load.assignedCarrierId == uid
                val batch = db.batch()
                batch.update(
                    loadSnap.reference,
                    mapOf(
                        "status" to "completed",
                        "deliveredAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                markRelatedAssignmentCompleted(batch, requestId, uid, isCarrierOwner)
                if (isCarrierOwner) {
                    val existingInvoices = db.collection("invoices")
                        .whereEqualTo("requestId", requestId)
                        .whereEqualTo("carrierId", uid)
                        .limit(1)
                        .get()
                        .await()
                    val acceptedOffer = db.collection("offers")
                        .whereEqualTo("requestId", requestId)
                        .whereEqualTo("carrierId", uid)
                        .whereEqualTo("status", "accepted")
                        .limit(1)
                        .get()
                        .await()
                    val amount = (acceptedOffer.documents.firstOrNull()?.get("price") as? Number)?.toDouble()
                        ?.takeIf { it > 0 } ?: 15000.0
                    if (existingInvoices.isEmpty) {
                        appendAutoInvoiceAndLedger(batch, load, uid, amount)
                    }
                }
                batch.commit().await()
            } else {
                loadSnap.reference.update(
                    mapOf(
                        "status" to status,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun completeDelivery(
        requestId: String,
        recipientName: String,
        recipientPhone: String,
        recipientRole: String?
    ): Result<Unit> {
        val path = "load_requests/$requestId"
        return try {
            val uid = requireUserId()
            val en = isEn()
            val cleanName = recipientName.trim()
            val cleanPhone = recipientPhone.trim()
            require(cleanName.isNotBlank() && cleanPhone.isNotBlank()) {
                if (en) "Recipient name and phone are required." else "Teslim alan adı ve telefon zorunludur."
            }

            val loadSnap = db.collection("load_requests").document(requestId).get().await()
            val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Job not found" else "Görev bulunamadı"))

            val isCarrierOwner = load.assignedCarrierId == uid
            val batch = db.batch()
            batch.update(
                loadSnap.reference,
                mapOf(
                    "recipientName" to cleanName.take(120),
                    "recipientPhone" to cleanPhone.take(40),
                    "recipientRole" to (recipientRole?.trim()?.takeIf { it.isNotEmpty() }?.take(80) ?: FieldValue.delete()),
                    "deliveredAt" to FieldValue.serverTimestamp(),
                    "status" to "completed",
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
            markRelatedAssignmentCompleted(batch, requestId, uid, isCarrierOwner)

            if (isCarrierOwner) {
                val existingInvoices = db.collection("invoices")
                    .whereEqualTo("requestId", requestId)
                    .whereEqualTo("carrierId", uid)
                    .limit(1)
                    .get()
                    .await()
                val acceptedOffer = db.collection("offers")
                    .whereEqualTo("requestId", requestId)
                    .whereEqualTo("carrierId", uid)
                    .whereEqualTo("status", "accepted")
                    .limit(1)
                    .get()
                    .await()
                val amount = (acceptedOffer.documents.firstOrNull()?.get("price") as? Number)?.toDouble()
                    ?.takeIf { it > 0 } ?: 15000.0
                if (existingInvoices.isEmpty) {
                    appendAutoInvoiceAndLedger(batch, load, uid, amount)
                }
            } else if (!load.assignedCarrierId.isNullOrBlank()) {
                batch.set(
                    db.collection("users").document(load.assignedCarrierId).collection("notifications").document(),
                    mapOf(
                        "userId" to load.assignedCarrierId,
                        "senderId" to uid,
                        "title" to if (en) "Driver Completed Delivery" else "Sürücü Teslimatı Tamamladı",
                        "body" to "${load.title} · ${if (en) "Recipient" else "Teslim alan"}: $cleanName ($cleanPhone)",
                        "linkRoute" to "tasiyici",
                        "read" to false,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }

            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    private suspend fun markRelatedAssignmentCompleted(
        batch: com.google.firebase.firestore.WriteBatch,
        requestId: String,
        uid: String,
        isCarrierOwner: Boolean
    ) {
        val assignDoc = runCatching {
            if (isCarrierOwner) {
                db.collection("assignments")
                    .whereEqualTo("requestId", requestId)
                    .whereEqualTo("carrierId", uid)
                    .limit(1)
                    .get()
                    .await()
                    .documents
                    .firstOrNull()
            } else {
                val byId = db.collection("assignments")
                    .whereEqualTo("requestId", requestId)
                    .whereEqualTo("driverUserId", uid)
                    .limit(1)
                    .get()
                    .await()
                    .documents
                    .firstOrNull()
                if (byId != null) byId else {
                    val email = auth.currentUser?.email?.trim()?.lowercase()?.takeIf { it.isNotBlank() }
                    if (email != null) {
                        db.collection("assignments")
                            .whereEqualTo("requestId", requestId)
                            .whereEqualTo("driverEmail", email)
                            .limit(1)
                            .get()
                            .await()
                            .documents
                            .firstOrNull()
                    } else null
                }
            }
        }.getOrNull() ?: return

        val updates = mutableMapOf<String, Any>(
            "status" to "completed",
            "updatedAt" to FieldValue.serverTimestamp()
        )
        if (!isCarrierOwner) {
            updates["driverUserId"] = uid
        }
        batch.update(assignDoc.reference, updates)
    }

    private fun appendAutoInvoiceAndLedger(
        batch: com.google.firebase.firestore.WriteBatch,
        load: LoadRequest,
        carrierUid: String,
        amount: Double
    ) {
        val invRef = db.collection("invoices").document()
        batch.set(
            invRef,
            mapOf(
                "requestId" to load.id,
                "carrierId" to carrierUid,
                "customerId" to load.customerId,
                "amount" to amount,
                "source" to "auto",
                "notes" to if (isEn()) "Auto-generated upon completed delivery" else "Teslimat tamamlandığı için otomatik oluşturuldu",
                "issuedAt" to FieldValue.serverTimestamp(),
                "createdAt" to FieldValue.serverTimestamp()
            )
        )
        val ledgerRef = db.collection("admin_ledger").document()
        batch.set(
            ledgerRef,
            mapOf(
                "invoiceId" to invRef.id,
                "requestId" to load.id,
                "carrierId" to carrierUid,
                "amount" to (amount * 0.10),
                "createdAt" to FieldValue.serverTimestamp()
            )
        )
    }

    // --- Live Location ---

    suspend fun updateLiveLocation(
        senderUid: String,
        senderNameFallback: String,
        lat: Double,
        lng: Double,
        speedKmh: Double?,
        heading: Double?,
        activeRequestIdHint: String? = null,
        vehiclePlateHint: String? = null
    ): Result<Unit> {
        val path = "live_locations/$senderUid"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == senderUid) {
                if (en) "User identity could not be verified for location sharing." else "Konum paylaşımı için kullanıcı kimliği doğrulanamadı."
            }

            val userSnap = db.collection("users").document(uid).get().await()
            val senderName = userSnap.getString("fullName")?.takeIf { it.isNotBlank() }
                ?: senderNameFallback.takeIf { it.isNotBlank() }
                ?: (if (en) "Carrier" else "Taşıyıcı")
            val userRole = userSnap.getString("role") ?: "tasiyici"
            val userEmail = (auth.currentUser?.email ?: userSnap.getString("email"))?.trim()?.lowercase()

            val carrierJobs = runCatching {
                db.collection("load_requests")
                    .whereEqualTo("assignedCarrierId", uid)
                    .get()
                    .await()
                    .toObjects(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
            }.getOrDefault(emptyList())

            val driverJobsById = runCatching {
                db.collection("load_requests")
                    .whereEqualTo("assignedDriverUserId", uid)
                    .get()
                    .await()
                    .toObjects(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
            }.getOrDefault(emptyList())

            val driverJobsByEmail = if (!userEmail.isNullOrBlank()) {
                runCatching {
                    db.collection("load_requests")
                        .whereEqualTo("assignedDriverEmail", userEmail)
                        .get()
                        .await()
                        .toObjects(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }.getOrDefault(emptyList())
            } else emptyList()

            val activeJobs = (carrierJobs + driverJobsById + driverJobsByEmail)
                .distinctBy { it.id }
                .filter { it.status in listOf("assigned", "in_transit") }

            val activeCustomerIds = activeJobs.map { it.customerId }.filter { it.isNotBlank() }.distinct().take(50)
            val activeFleetCarrierIds = activeJobs.mapNotNull { it.assignedCarrierId }.filter { it.isNotBlank() && it != uid }.distinct().take(50)

            val primaryJob = activeRequestIdHint?.let { hint -> activeJobs.find { it.id == hint } }
                ?: activeJobs.firstOrNull { it.status == "in_transit" }
                ?: activeJobs.firstOrNull()

            val effectiveCarrierId = primaryJob?.assignedCarrierId ?: uid
            val isDriverMode = userRole == "surucu" || (primaryJob != null && primaryJob.assignedCarrierId != uid)
            val effectivePlate = vehiclePlateHint?.takeIf { it.isNotBlank() }?.take(30)
                ?: primaryJob?.assignedVehiclePlate?.take(30)
            val effectiveReqId = activeRequestIdHint?.takeIf { it.isNotBlank() }?.take(128)
                ?: primaryJob?.id?.take(128)

            val docRef = db.collection("live_locations").document(uid)
            val exists = docRef.get().await().exists()
            if (exists) {
                docRef.update(
                    mapOf(
                        "carrierId" to effectiveCarrierId,
                        "carrierName" to senderName.take(120),
                        "driverUserId" to (if (isDriverMode) uid else FieldValue.delete()),
                        "driverName" to (if (isDriverMode) senderName.take(120) else FieldValue.delete()),
                        "vehiclePlate" to (effectivePlate ?: FieldValue.delete()),
                        "activeRequestId" to (effectiveReqId ?: FieldValue.delete()),
                        "latitude" to lat,
                        "longitude" to lng,
                        "speedKmh" to (speedKmh?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "heading" to (heading?.takeIf { it >= 0 } ?: FieldValue.delete()),
                        "activeCustomerIds" to activeCustomerIds,
                        "activeFleetCarrierIds" to activeFleetCarrierIds,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            } else {
                val payload = mapOf(
                    "carrierId" to effectiveCarrierId,
                    "carrierName" to senderName.take(120),
                    "driverUserId" to if (isDriverMode) uid else null,
                    "driverName" to if (isDriverMode) senderName.take(120) else null,
                    "vehiclePlate" to effectivePlate,
                    "activeRequestId" to effectiveReqId,
                    "latitude" to lat,
                    "longitude" to lng,
                    "speedKmh" to speedKmh?.takeIf { it >= 0 },
                    "heading" to heading?.takeIf { it >= 0 },
                    "activeCustomerIds" to activeCustomerIds,
                    "activeFleetCarrierIds" to activeFleetCarrierIds,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                docRef.set(payload).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    // --- Notifications & Admin Operations ---

    suspend fun markNotificationsRead(userId: String): Result<Unit> {
        val path = "users/$userId/notifications"
        return try {
            val uid = requireUserId()
            check(uid == userId) {
                if (isEn()) "You do not have permission to update notifications." else "Bildirim güncelleme yetkiniz yok."
            }
            val unreadSnap = db.collection("users").document(uid)
                .collection("notifications")
                .whereEqualTo("read", false)
                .get()
                .await()
            if (unreadSnap.isEmpty) return Result.success(Unit)
            val batch = db.batch()
            unreadSnap.documents.forEach { doc ->
                batch.update(
                    doc.reference,
                    mapOf("read" to true, "updatedAt" to FieldValue.serverTimestamp())
                )
            }
            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateLeadStatus(leadId: String, status: String, notes: String?): Result<Unit> {
        val path = "leads/$leadId"
        return try {
            requireUserId()
            db.collection("leads").document(leadId)
                .update(
                    mapOf(
                        "status" to status,
                        "notes" to (notes?.trim()?.takeIf { it.isNotEmpty() } ?: FieldValue.delete()),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                .await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun createManualInvoice(
        requestId: String?,
        carrierId: String?,
        customerId: String?,
        amount: Double,
        notes: String?
    ): Result<Unit> {
        var path = "invoices"
        return try {
            requireUserId()
            require(amount > 0) {
                if (isEn()) "Invoice amount must be greater than 0." else "Fatura tutarı 0'dan büyük olmalıdır."
            }
            val invRef = db.collection("invoices").document()
            path = invRef.path
            val batch = db.batch()
            val invPayload = mapOf(
                "requestId" to requestId?.takeIf { it.isNotBlank() },
                "carrierId" to carrierId?.takeIf { it.isNotBlank() },
                "customerId" to customerId?.takeIf { it.isNotBlank() },
                "amount" to amount,
                "source" to "manual",
                "notes" to notes?.trim()?.takeIf { it.isNotEmpty() }?.take(500),
                "issuedAt" to FieldValue.serverTimestamp(),
                "createdAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            batch.set(invRef, invPayload)

            val ledgerRef = db.collection("admin_ledger").document()
            val ledgerPayload = mapOf(
                "invoiceId" to invRef.id,
                "requestId" to requestId?.takeIf { it.isNotBlank() },
                "carrierId" to carrierId?.takeIf { it.isNotBlank() },
                "amount" to (amount * 0.10),
                "createdAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            batch.set(ledgerRef, ledgerPayload)

            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    // --- Dashboard Assistant ---

    suspend fun askDashboardAssistant(
        userId: String,
        role: String,
        prompt: String,
        publicProfiles: List<PublicProfile>
    ): Pair<String, List<AssistantActionLink>> {
        val q = prompt.lowercase()
        val links = mutableListOf<AssistantActionLink>()
        val nameMap = publicProfiles.associate { it.id to it.displayName }
        val lang = LanguageStore.current
        val en = lang == AppLanguage.EN

        return try {
            if (role == "musteri") {
                val myLoads = observeCustomerLoads(userId).first()
                if (q.contains("tekrar") || q.contains("önceki") || q.contains("ilan") || q.contains("repeat") || q.contains("previous") || q.contains("load")) {
                    val last = myLoads.maxByOrNull { it.createdAt.toEpochMillis() }
                    if (last == null) {
                        links.add(AssistantActionLink(if (en) "Create New Load" else "Yeni İlan Oluştur", "yeni_ilan"))
                        return (if (en) "You don't have any past cargo listings yet. You can create your first listing now." else "Henüz geçmiş bir yük ilanınız bulunmuyor. Hemen ilk ilanınızı oluşturabilirsiniz.") to links
                    }
                    links.add(AssistantActionLink(if (en) "Create New Load" else "Yeni İlan Oluştur", "yeni_ilan"))
                    links.add(AssistantActionLink(if (en) "View Listing Details" else "İlan Detayını Gör", "talep/${last.id}"))
                    return if (en) {
                        """
                        Found your latest listing:
                        • ${last.title}
                        • Route: ${last.pickupAddress} → ${last.deliveryAddress}
                        • Vehicle: ${LogisticsConstants.vehicleLabel(last.vehicleType, lang)}${last.weightKg?.let { " · ${it.toInt()} kg" } ?: ""}

                        Use the shortcut below to create a new listing with similar details.
                        """.trimIndent() to links
                    } else {
                        """
                        Son ilanınız bulundu:
                        • ${last.title}
                        • Güzergah: ${last.pickupAddress} → ${last.deliveryAddress}
                        • Araç: ${LogisticsConstants.vehicleLabel(last.vehicleType, lang)}${last.weightKg?.let { " · ${it.toInt()} kg" } ?: ""}

                        Benzer bilgilerle yeni bir ilan açmak için aşağıdaki kısayolu kullanabilirsiniz.
                        """.trimIndent() to links
                    }
                }

                if (q.contains("yakın") || q.contains("taşıyıcı") || q.contains("konum") || q.contains("near") || q.contains("carrier") || q.contains("location")) {
                    val ref = myLoads.firstOrNull { it.pickupLat != null && it.pickupLng != null }
                    val locs = observeCustomerLiveLocations(userId).first()
                    if (ref == null || locs.isEmpty()) {
                        links.add(AssistantActionLink(if (en) "Go to Open Requests" else "Açık Taleplere Git", "talepler"))
                        return (if (en) "No reference pickup point or carrier sharing live location on an active job was found." else "Referans alım noktası veya aktif işinizde konum paylaşan taşıyıcı bulunamadı.") to links
                    }
                    val scored = locs.map { l ->
                        val km = GeoUtils.haversineKm(ref.pickupLat!!, ref.pickupLng!!, l.latitude, l.longitude)
                        Triple(nameMap[l.carrierId] ?: l.carrierName.ifBlank { if (en) "Carrier" else "Taşıyıcı" }, km, l.speedKmh ?: 0.0)
                    }.sortedBy { it.second }.take(5)
                    val lines = scored.joinToString("\n") { (name, km, spd) ->
                        if (en) "• $name — ${String.format(lang.locale, "%.1f", km)} km away (${if (spd > 5) "${spd.toInt()} km/h" else "Stopped"})"
                        else "• $name — ${String.format(lang.locale, "%.1f", km)} km uzakta (${if (spd > 5) "${spd.toInt()} km/sa" else "Duruyor"})"
                    }
                    links.add(AssistantActionLink(if (en) "Open Map in Listing" else "İlan Detayında Haritayı Aç", "talep/${ref.id}"))
                    return (if (en) "Closest active carriers to ${ref.pickupAddress}:\n\n$lines" else "${ref.pickupAddress} çıkış noktasına en yakın aktif taşıyıcılar:\n\n$lines") to links
                }

                links.add(AssistantActionLink(if (en) "Create Load" else "Yük Oluştur", "yeni_ilan"))
                links.add(AssistantActionLink(if (en) "Contracts" else "Sözleşmeler", "sozlesmeler"))
                (if (en) "I can help you repeat your latest listing, find active carriers near pickup, or summarize your active shipments." else "Size son ilanınızı tekrarlama, alım noktasına yakın aktif taşıyıcıları listeleme veya aktif işlerinizi özetleme konusunda yardımcı olabilirim.") to links
            } else {
                if (q.contains("yakın") || q.contains("açık") || q.contains("talep") || q.contains("kapasite") ||
                    q.contains("near") || q.contains("open") || q.contains("request") || q.contains("capacity")
                ) {
                    val myLoc = observeCarrierLiveLocation(userId).first().firstOrNull()
                    val openLoads = observeOpenLoads(userId).first()
                    val myMaxCap = observeVehiclesByCarrier(userId).first().mapNotNull { it.loadCapacityKg }.maxOrNull()
                    if (openLoads.isEmpty()) {
                        links.add(AssistantActionLink(if (en) "Open Location Sharing" else "Konum Paylaşımını Aç", "konum"))
                        return (if (en) "There are currently no open cargo listings." else "Şu anda açık yük ilanı bulunmuyor.") to links
                    }
                    val scored = openLoads.map { lr ->
                        val km = if (myLoc != null && lr.pickupLat != null && lr.pickupLng != null) {
                            GeoUtils.haversineKm(myLoc.latitude, myLoc.longitude, lr.pickupLat, lr.pickupLng)
                        } else null
                        val capFit = myMaxCap == null || lr.weightKg == null || myMaxCap >= lr.weightKg
                        Triple(lr, km, capFit)
                    }.sortedBy { it.second ?: Double.MAX_VALUE }.take(5)
                    val lines = scored.joinToString("\n") { (lr, km, capFit) ->
                        val distStr = km?.let { "${String.format(lang.locale, "%.1f", it)} km" } ?: (if (en) "No GPS" else "Konum yok")
                        val capStr = if (capFit) (if (en) "Capacity OK" else "Kapasite uygun") else (if (en) "Over capacity" else "Kapasite aşımı")
                        "• ${lr.title} ($distStr · ${lr.weightKg?.toInt() ?: "?"} kg · $capStr)"
                    }
                    scored.firstOrNull()?.first?.let {
                        links.add(AssistantActionLink(if (en) "Bid on First Listing" else "İlk İlana Teklif Ver", "talep/${it.id}"))
                    }
                    links.add(AssistantActionLink(if (en) "All Open Requests" else "Tüm Açık Talepler", "talepler"))
                    return (if (en) "Featured open requests for your location and fleet:\n\n$lines" else "Mevcut konum ve filonuza göre öne çıkan açık talepler:\n\n$lines") to links
                }

                if (q.contains("rota") || q.contains("mesafe") || q.contains("süre") || q.contains("eta") || q.contains("route") || q.contains("distance")) {
                    val active = observeCarrierLoads(userId).first()
                        .firstOrNull { it.status == "assigned" || it.status == "in_transit" }
                    if (active == null || active.pickupLat == null || active.deliveryLat == null) {
                        links.add(AssistantActionLink(if (en) "My Carrier Card" else "Taşıyıcı Kartım", "tasiyici"))
                        return (if (en) "You do not have an active transport job to calculate a route for." else "Rota hesaplanacak aktif bir taşıma göreviniz henüz yok.") to links
                    }
                    val km = GeoUtils.haversineKm(active.pickupLat, active.pickupLng!!, active.deliveryLat, active.deliveryLng!!)
                    val etaHours = km / 60.0
                    links.add(AssistantActionLink(if (en) "Live Tracking" else "Canlı Takip", "takip/${active.id}"))
                    links.add(AssistantActionLink(if (en) "Job Chat" else "İş Sohbeti", "is/${active.id}"))
                    return if (en) {
                        """
                        Route summary for your active job:
                        • ${active.title}
                        • Origin: ${active.pickupAddress}
                        • Destination: ${active.deliveryAddress}
                        • Estimated Distance: ${String.format(lang.locale, "%.1f", km)} km
                        • Estimated Time (60 km/h): ${GeoUtils.formatEta(etaHours, lang)}
                        """.trimIndent() to links
                    } else {
                        """
                        Aktif işiniz için rota özeti:
                        • ${active.title}
                        • Çıkış: ${active.pickupAddress}
                        • Varış: ${active.deliveryAddress}
                        • Tahmini Mesafe: ${String.format(lang.locale, "%.1f", km)} km
                        • Tahmini Süre (60 km/sa): ${GeoUtils.formatEta(etaHours, lang)}
                        """.trimIndent() to links
                    }
                }

                links.add(AssistantActionLink(if (en) "Browse Open Requests" else "Açık Talepleri Gör", "talepler"))
                links.add(AssistantActionLink(if (en) "Share Location" else "Konum Paylaş", "konum"))
                (if (en) "I can list the closest open loads to your location, check capacity fit, or calculate the route for your active job." else "Konumunuza en yakın açık talepleri listeleyebilir, kapasitenize uygun yükleri bulabilir veya aktif işinizin rotasını hesaplayabilirim.") to links
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.LIST, "assistant")
            val errFallback = if (en) "Unknown error" else "Bilinmeyen hata"
            val prefix = if (en) "An error occurred while loading data" else "Veriler alınırken bir hata oluştu"
            "$prefix: ${e.localizedMessage ?: errFallback}" to emptyList()
        }
    }

    // --- Job Chat & Confirmation-Gated AI Agent ---

    suspend fun sendJobMessage(
        requestId: String,
        senderId: String,
        content: String,
        askAgent: Boolean,
        aiAnswerProvider: (suspend (LoadRequest, List<Offer>, Contract?) -> String)? = null
    ): Result<Unit> {
        val path = "load_requests/$requestId/messages"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == senderId) { if (en) "User identity could not be verified." else "Kullanıcı kimliği doğrulanamadı." }
            val cleanContent = content.trim().take(4000)
            require(cleanContent.isNotEmpty()) { if (en) "Message cannot be empty." else "Mesaj boş olamaz." }

            val loadSnap = db.collection("load_requests").document(requestId).get().await()
            val load = loadSnap.toObject(LoadRequest::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Listing not found" else "İlan bulunamadı"))

            val participantIds = listOfNotNull(uid, load.customerId, load.assignedCarrierId).distinct()
            val msgCol = db.collection("load_requests").document(requestId).collection("messages")

            msgCol.document().set(
                mapOf(
                    "requestId" to requestId,
                    "senderId" to uid,
                    "participantIds" to participantIds,
                    "kind" to "user",
                    "content" to cleanContent,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()

            if (!askAgent) return Result.success(Unit)

            val isCustomer = load.customerId == uid
            val isAssigned = load.assignedCarrierId == uid
            val offersSnap = if (isCustomer) {
                db.collection("offers")
                    .whereEqualTo("requestId", requestId)
                    .whereEqualTo("customerId", uid)
                    .get().await()
            } else {
                db.collection("offers")
                    .whereEqualTo("requestId", requestId)
                    .whereEqualTo("carrierId", uid)
                    .get().await()
            }
            val offers = offersSnap.toObjects(Offer::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)

            val contractSnap = db.collection("contracts")
                .whereEqualTo("requestId", requestId)
                .whereEqualTo(if (isCustomer) "customerId" else "carrierId", uid)
                .limit(1)
                .get()
                .await()
            val contract = contractSnap.documents.firstOrNull()
                ?.toObject(Contract::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)

            val lower = cleanContent.lowercase()
            val priceMatch = Regex("(\\d{3,8})").find(cleanContent)?.groupValues?.get(1)?.toDoubleOrNull()

            suspend fun addAgentMessage(text: String) {
                msgCol.document().set(
                    mapOf(
                        "requestId" to requestId,
                        "participantIds" to participantIds,
                        "kind" to "agent",
                        "content" to text,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }

            suspend fun addActionCard(
                cardText: String,
                actionType: String,
                param1: String? = null,
                param2: String? = null
            ) {
                val payload = mapOf(
                    "requestId" to requestId,
                    "participantIds" to participantIds,
                    "kind" to "action",
                    "content" to cardText,
                    "actionType" to actionType,
                    "actionParam1" to param1,
                    "actionParam2" to param2,
                    "actionStatus" to "pending",
                    "actionFor" to uid,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                msgCol.document().set(payload).await()
            }

            val lang = LanguageStore.current
            if (!isCustomer && load.status == "open" && priceMatch != null &&
                (lower.contains("teklif") || lower.contains("offer") || lower.contains("bid") || lower.contains("quote") ||
                    lower.contains("tl") || lower.contains("try") || lower.contains("₺") || lower.contains("fiyat") || lower.contains("price"))
            ) {
                val formatted = GeoUtils.formatCurrencyTry(priceMatch, lang)
                addActionCard(
                    cardText = if (en) "Submit offer of $formatted" else "$formatted tutarında teklif ver",
                    actionType = "make_offer",
                    param1 = priceMatch.toString(),
                    param2 = if (en) "Offer submitted via job chat" else "İş sohbeti üzerinden iletilen teklif"
                )
                addAgentMessage(
                    if (en) "I created an approval card for your $formatted offer. The record updates once you approve it."
                    else "$formatted tutarındaki teklif işlemini onayınıza sundum. Onayladığınızda kayıt güncellenecektir."
                )
                return Result.success(Unit)
            }

            if (isCustomer && load.status == "open" &&
                (lower.contains("kabul") || lower.contains("onayla") || lower.contains("accept") || lower.contains("approve")) &&
                offers.any { it.status == "pending" }
            ) {
                val bestOffer = offers.filter { it.status == "pending" }.minByOrNull { it.price }!!
                val formatted = GeoUtils.formatCurrencyTry(bestOffer.price, lang)
                addActionCard(
                    cardText = if (en) "Accept offer of $formatted" else "$formatted teklifini kabul et",
                    actionType = "accept_offer",
                    param1 = bestOffer.id
                )
                addAgentMessage(
                    if (en) "I sent an approval card to accept the lowest offer ($formatted)."
                    else "En uygun teklifi ($formatted) kabul etme işlemini onayınıza sundum."
                )
                return Result.success(Unit)
            }

            if (isAssigned && (lower.contains("yola") || lower.contains("yolda") || lower.contains("çık") ||
                    lower.contains("transit") || lower.contains("depart") || lower.contains("on the way") || lower.contains("started"))
            ) {
                addActionCard(
                    cardText = if (en) "Update status to \"In Transit\"" else "Durumu \"Yolda\" olarak güncelle",
                    actionType = "update_status",
                    param1 = "in_transit"
                )
                addAgentMessage(
                    if (en) "I added an approval card to mark this job \"In Transit\"."
                    else "İş durumunu \"Yolda\" yapmak için onay kartını ekledim."
                )
                return Result.success(Unit)
            }

            if (isAssigned && (lower.contains("teslim") || lower.contains("tamamla") || lower.contains("bitti") ||
                    lower.contains("deliver") || lower.contains("complete") || lower.contains("done"))
            ) {
                addActionCard(
                    cardText = if (en) "Complete delivery (auto-creates invoice)" else "Teslimatı tamamla (fatura otomatik oluşur)",
                    actionType = "update_status",
                    param1 = "completed"
                )
                addAgentMessage(
                    if (en) "I sent an approval card to complete delivery and auto-generate the invoice."
                    else "Teslimatı tamamlama ve otomatik fatura oluşturma işlemini onayınıza sundum."
                )
                return Result.success(Unit)
            }

            if (contract != null && (lower.contains("sözleşme") || lower.contains("imza") || lower.contains("onay") ||
                    lower.contains("contract") || lower.contains("sign") || lower.contains("approve"))
            ) {
                addActionCard(
                    cardText = if (en) "Approve contract" else "Sözleşmeyi onayla",
                    actionType = "approve_contract"
                )
                addAgentMessage(
                    if (en) "You can use the approval card below to digitally sign the transport contract."
                    else "Taşıma sözleşmesini dijital olarak onaylamak için onay kartını kullanabilirsiniz."
                )
                return Result.success(Unit)
            }

            val aiReply = aiAnswerProvider?.invoke(load, offers, contract)
                ?: throw IllegalStateException(if (en) "AI advisor is not configured." else "Yapay zeka danışmanı yapılandırılmadı.")
            addAgentMessage(aiReply)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun resolveJobAction(
        requestId: String,
        messageId: String,
        userId: String,
        userDisplayName: String,
        approve: Boolean
    ): Result<Unit> {
        val path = "load_requests/$requestId/messages/$messageId"
        return try {
            val uid = requireUserId()
            val en = isEn()
            check(uid == userId) { if (en) "User identity could not be verified." else "Kullanıcı kimliği doğrulanamadı." }

            val msgRef = db.collection("load_requests").document(requestId)
                .collection("messages").document(messageId)
            val msgSnap = msgRef.get().await()
            val msg = msgSnap.toObject(JobMessage::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: return Result.failure(IllegalArgumentException(if (en) "Action suggestion not found" else "Öneri bulunamadı"))

            if (msg.actionFor != uid) {
                return Result.failure(IllegalStateException(if (en) "Only the requesting user can approve this action" else "Bu öneriyi yalnızca isteyen kullanıcı onaylayabilir"))
            }
            if (msg.actionStatus != "pending") {
                return Result.failure(IllegalStateException(if (en) "This action has already been resolved" else "Bu öneri zaten sonuçlandı"))
            }

            var resultText = if (en) "Action declined." else "İşlem reddedildi."
            if (approve) {
                when (msg.actionType) {
                    "make_offer" -> {
                        val price = msg.actionParam1?.toDoubleOrNull() ?: 0.0
                        val res = submitOrUpdateOffer(requestId, uid, userDisplayName, price, msg.actionParam2)
                        if (res.isFailure) return res
                    }
                    "accept_offer" -> {
                        val offerId = msg.actionParam1 ?: ""
                        val res = updateOfferStatus(offerId, "accepted")
                        if (res.isFailure) return res
                    }
                    "update_status" -> {
                        val status = msg.actionParam1 ?: "in_transit"
                        val res = updateLoadStatus(requestId, status)
                        if (res.isFailure) return res
                    }
                    "approve_contract" -> {
                        val res = approveContract(requestId, uid)
                        if (res.isFailure) return res
                    }
                }
                resultText = if (en) "Completed: ${msg.content}" else "Tamamlandı: ${msg.content}"
            }

            msgRef.update(
                mapOf(
                    "actionStatus" to if (approve) "approved" else "rejected",
                    "resolvedBy" to uid,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()

            db.collection("load_requests").document(requestId)
                .collection("messages").document()
                .set(
                    mapOf(
                        "requestId" to requestId,
                        "participantIds" to msg.participantIds,
                        "kind" to "agent",
                        "content" to resultText,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                .await()

            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }
}
