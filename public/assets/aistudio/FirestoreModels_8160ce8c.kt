package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

fun Timestamp?.toEpochMillis(fallback: Long = 0L): Long =
    this?.toDate()?.time ?: fallback

@Keep
@IgnoreExtraProperties
data class UserProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val email: String = "",
    val role: String = "musteri", // "musteri" | "tasiyici" | "admin"
    val fullName: String = "",
    val phone: String? = null,
    val companyName: String? = null,
    val taxNo: String? = null,
    val taxOffice: String? = null,
    val address: String? = null,
    val department: String? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PublicProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "",
    val companyName: String? = null,
    val role: String = "musteri",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class LoadRequest(
    @DocumentId val id: String = "",
    val customerId: String = "",
    val customerName: String = "",
    val assignedCarrierId: String? = null,
    val assignedCarrierName: String? = null,
    val assignedVehicleId: String? = null,
    val assignedVehiclePlate: String? = null,
    val assignedVehicleBrandModel: String? = null,
    val assignedDriverId: String? = null,
    val assignedDriverUserId: String? = null,
    val assignedDriverEmail: String? = null,
    val assignedDriverName: String? = null,
    val title: String = "",
    val description: String? = null,
    val weightKg: Double? = null,
    val lengthCm: Double? = null,
    val widthCm: Double? = null,
    val heightCm: Double? = null,
    val vehicleType: String = "panelvan",
    val pickupAddress: String = "",
    val deliveryAddress: String = "",
    val pickupLat: Double? = null,
    val pickupLng: Double? = null,
    val deliveryLat: Double? = null,
    val deliveryLng: Double? = null,
    val status: String = "open", // "open" | "assigned" | "in_transit" | "completed" | "cancelled"
    val recipientName: String? = null,
    val recipientPhone: String? = null,
    val recipientRole: String? = null,
    @ServerTimestamp val driverAcceptedAt: Timestamp? = null,
    @ServerTimestamp val deliveredAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Offer(
    @DocumentId val id: String = "",
    val requestId: String = "",
    val customerId: String = "",
    val carrierId: String = "",
    val carrierName: String = "",
    val vehicleId: String? = null,
    val vehiclePlate: String? = null,
    val vehicleBrandModel: String? = null,
    val price: Double = 0.0,
    val message: String? = null,
    val status: String = "pending", // "pending" | "accepted" | "rejected" | "withdrawn"
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Contract(
    @DocumentId val id: String = "",
    val requestId: String = "",
    val offerId: String = "",
    val customerId: String = "",
    val carrierId: String = "",
    val price: Double = 0.0,
    val content: String = "",
    @ServerTimestamp val customerApprovedAt: Timestamp? = null,
    @ServerTimestamp val carrierApprovedAt: Timestamp? = null,
    @ServerTimestamp val fullySignedAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Vehicle(
    @DocumentId val id: String = "",
    val carrierId: String = "",
    val plate: String = "",
    val brandModel: String? = null,
    val loadLengthCm: Double? = null,
    val loadWidthCm: Double? = null,
    val loadHeightCm: Double? = null,
    val loadCapacityKg: Double? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Driver(
    @DocumentId val id: String = "",
    val carrierId: String = "",
    val vehicleId: String? = null,
    val driverUserId: String? = null,
    val driverEmail: String? = null,
    val fullName: String = "",
    val phone: String? = null,
    val licenseNo: String? = null,
    val licenseImageUri: String? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Assignment(
    @DocumentId val id: String = "",
    val requestId: String = "",
    val carrierId: String = "",
    val carrierName: String? = null,
    val customerId: String? = null,
    val customerName: String? = null,
    val vehicleId: String? = null,
    val vehiclePlate: String? = null,
    val vehicleBrandModel: String? = null,
    val vehicleCapacityKg: Double? = null,
    val driverId: String? = null,
    val driverUserId: String? = null,
    val driverEmail: String? = null,
    val driverName: String? = null,
    val driverPhone: String? = null,
    val loadTitle: String? = null,
    val pickupAddress: String? = null,
    val deliveryAddress: String? = null,
    val pickupLat: Double? = null,
    val pickupLng: Double? = null,
    val deliveryLat: Double? = null,
    val deliveryLng: Double? = null,
    val weightKg: Double? = null,
    val vehicleType: String? = null,
    val status: String = "pending_driver", // "auto_assigned" | "pending_driver" | "accepted" | "in_transit" | "completed" | "rejected"
    val autoAssigned: Boolean = false,
    val notes: String? = null,
    @ServerTimestamp val acceptedAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class LiveLocation(
    @DocumentId val id: String = "",
    val carrierId: String = "",
    val carrierName: String = "",
    val driverUserId: String? = null,
    val driverName: String? = null,
    val vehiclePlate: String? = null,
    val activeRequestId: String? = null,
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val speedKmh: Double? = null,
    val heading: Double? = null,
    val activeCustomerIds: List<String> = emptyList(),
    val activeFleetCarrierIds: List<String> = emptyList(),
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class JobMessage(
    @DocumentId val id: String = "",
    val requestId: String = "",
    val senderId: String? = null,
    val participantIds: List<String> = emptyList(),
    val kind: String = "user", // "user" | "agent" | "action"
    val content: String = "",
    val actionType: String? = null,
    val actionParam1: String? = null,
    val actionParam2: String? = null,
    val actionStatus: String? = null,
    val actionFor: String? = null,
    val resolvedBy: String? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Invoice(
    @DocumentId val id: String = "",
    val requestId: String? = null,
    val carrierId: String? = null,
    val customerId: String? = null,
    val amount: Double = 0.0,
    val source: String = "auto", // "auto" | "manual"
    val notes: String? = null,
    @ServerTimestamp val issuedAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AdminLedger(
    @DocumentId val id: String = "",
    val invoiceId: String? = null,
    val requestId: String? = null,
    val carrierId: String? = null,
    val amount: Double = 0.0,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Lead(
    @DocumentId val id: String = "",
    val fullName: String = "",
    val email: String? = null,
    val phone: String? = null,
    val message: String? = null,
    val status: String = "yeni",
    val notes: String? = null,
    val source: String = "landing",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class RoleAudit(
    @DocumentId val id: String = "",
    val userId: String = "",
    val userName: String = "",
    val action: String = "",
    val role: String = "",
    val changedBy: String? = null,
    @ServerTimestamp val changedAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class UserNotification(
    @DocumentId val id: String = "",
    val userId: String = "",
    val senderId: String = "",
    val title: String = "",
    val body: String? = null,
    val linkRoute: String? = null,
    val read: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

data class AssistantActionLink(
    val label: String,
    val route: String
)
