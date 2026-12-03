package com.example.data

import com.google.gson.annotations.SerializedName

data class OkResponse(
    val ok: Boolean = true,
    val status: String? = null,
    val finalPrice: Double? = null
)

data class ApiErrorResponse(
    val error: String? = null
)

// ==================== AUTH & PROFILE ====================

data class DbUserDto(
    val id: Int = 0,
    val uid: String = "",
    val email: String = "",
    val role: String = "musteri", // "musteri" | "tasiyici" | "surucu" | "admin"
    val department: String? = null,
    val fullName: String? = null,
    val phone: String? = null,
    val companyName: String? = null,
    val taxNo: String? = null,
    val taxOffice: String? = null,
    val address: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class ProfileUpdateRequest(
    val fullName: String? = null,
    val phone: String? = null,
    val companyName: String? = null,
    val taxNo: String? = null,
    val taxOffice: String? = null,
    val address: String? = null,
    val role: String? = null // "musteri" | "tasiyici" | "surucu"
)

// ==================== DASHBOARD & NOTIFICATIONS ====================

data class DashboardKpisDto(
    val openLoads: Int = 0,
    val myLoads: Int = 0,
    val activeShipments: Int = 0,
    val completedJobs: Int = 0,
    val pendingOffers: Int = 0,
    val unsignedContracts: Int = 0,
    val vehicleCount: Int = 0,
    val driverCount: Int = 0,
    val totalVolume: Double = 0.0
)

data class ActiveShipmentDto(
    val id: String = "",
    val title: String = "",
    val vehicleType: String = "",
    val pickupAddress: String = "",
    val deliveryAddress: String = "",
    val status: String = "",
    val assignedCarrierId: Int? = null,
    val assignedVehiclePlate: String? = null,
    val liveLocation: LiveLocationDto? = null
)

data class DashboardSummaryDto(
    val kpis: DashboardKpisDto = DashboardKpisDto(),
    val activeShipments: List<ActiveShipmentDto> = emptyList()
)

data class NotificationDto(
    val id: String = "",
    val userId: Int = 0,
    val title: String = "",
    val body: String = "",
    val link: String? = null,
    val isRead: Int = 0,
    val createdAt: String? = null
)

data class NotificationsResponseDto(
    val unreadCount: Int = 0,
    val items: List<NotificationDto> = emptyList()
)

data class MarkNotificationsReadRequest(
    val id: String? = null
)

// ==================== LOADS & CHAT ====================

data class LoadItemDto(
    val id: String = "",
    val customerId: Int = 0,
    val assignedCarrierId: Int? = null,
    val assignedVehicleId: String? = null,
    val assignedVehiclePlate: String? = null,
    val assignedVehicleBrandModel: String? = null,
    val assignedDriverId: String? = null,
    val assignedDriverUserId: Int? = null,
    val assignedDriverEmail: String? = null,
    val assignedDriverName: String? = null,
    val title: String = "",
    val description: String? = null,
    val vehicleType: String = "panelvan",
    val pickupAddress: String = "",
    val deliveryAddress: String = "",
    val pickupLat: Double? = null,
    val pickupLng: Double? = null,
    val deliveryLat: Double? = null,
    val deliveryLng: Double? = null,
    val weightKg: Double? = null,
    val lengthCm: Double? = null,
    val widthCm: Double? = null,
    val heightCm: Double? = null,
    val status: String = "open",
    val recipientName: String? = null,
    val recipientPhone: String? = null,
    val recipientRole: String? = null,
    val driverAcceptedAt: String? = null,
    val deliveredAt: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val customerName: String? = null,
    val carrierName: String? = null,
    val carrierCompany: String? = null,
    val carrierPhone: String? = null,
    val offerCount: Int = 0,
    val lowestOffer: Double? = null
)

data class CreateLoadRequest(
    val title: String,
    val description: String? = null,
    val vehicleType: String,
    val pickupAddress: String,
    val deliveryAddress: String,
    val pickupLat: Double? = null,
    val pickupLng: Double? = null,
    val deliveryLat: Double? = null,
    val deliveryLng: Double? = null,
    val weightKg: Double? = null,
    val lengthCm: Double? = null,
    val widthCm: Double? = null,
    val heightCm: Double? = null
)

data class UpdateLoadStatusRequest(
    val status: String, // "open" | "assigned" | "in_transit" | "completed" | "cancelled"
    val recipientName: String? = null,
    val recipientPhone: String? = null,
    val recipientRole: String? = null
)

data class JobMessageDto(
    val id: String = "",
    val requestId: String = "",
    val senderId: Int? = null,
    val senderName: String? = null,
    val kind: String = "message",
    val content: String = "",
    val createdAt: String? = null
)

data class CreateJobMessageRequest(
    val content: String,
    val kind: String = "message"
)

data class AssignmentDetailDto(
    val vehiclePlate: String? = null,
    val vehicleModel: String? = null,
    val driverName: String? = null,
    val driverPhone: String? = null,
    val notes: String? = null
)

data class LoadDetailResponseDto(
    val load: LoadItemDto,
    val offers: List<OfferDto> = emptyList(),
    val contract: ContractDto? = null,
    val messages: List<JobMessageDto> = emptyList(),
    val liveLocation: LiveLocationDto? = null,
    val assignment: AssignmentDetailDto? = null
)

// ==================== OFFERS & CONTRACTS ====================

data class OfferDto(
    val id: String = "",
    val requestId: String = "",
    val carrierId: Int = 0,
    val vehicleId: String? = null,
    val vehiclePlate: String? = null,
    val vehicleBrandModel: String? = null,
    val price: Double = 0.0,
    val counterPrice: Double? = null,
    val counterBy: Int? = null,
    val message: String? = null,
    val status: String = "pending",
    val rank: Int? = null,
    val carrierName: String? = null,
    val carrierCompany: String? = null,
    val loadTitle: String? = null,
    val loadStatus: String? = null,
    val pickupAddress: String? = null,
    val deliveryAddress: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class CreateOfferRequest(
    val price: Double,
    val message: String? = null,
    val vehicleId: String? = null,
    val vehiclePlate: String? = null,
    val vehicleBrandModel: String? = null
)

data class OfferActionRequest(
    val status: String // "accepted" | "rejected" | "withdrawn"
)

data class CounterOfferRequest(
    val counterPrice: Double,
    val note: String? = null
)

data class ContractDto(
    val id: String = "",
    val requestId: String = "",
    val offerId: String = "",
    val customerId: Int = 0,
    val carrierId: Int = 0,
    val price: Double = 0.0,
    val content: String = "",
    val customerApprovedAt: String? = null,
    val carrierApprovedAt: String? = null,
    val fullySignedAt: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val loadTitle: String? = null
)

// ==================== FLEET, DRIVERS & GPS ====================

data class VehicleDto(
    val id: String = "",
    val carrierId: Int = 0,
    val plate: String = "",
    val brandModel: String? = null,
    val loadCapacityKg: Double? = null,
    val loadLengthCm: Double? = null,
    val loadWidthCm: Double? = null,
    val loadHeightCm: Double? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class CreateVehicleRequest(
    val plate: String,
    val brandModel: String? = null,
    val loadCapacityKg: Double? = null,
    val loadLengthCm: Double? = null,
    val loadWidthCm: Double? = null,
    val loadHeightCm: Double? = null
)

data class DriverDto(
    val id: String = "",
    val carrierId: Int = 0,
    val vehicleId: String? = null,
    val driverUserId: Int? = null,
    val driverEmail: String? = null,
    val fullName: String = "",
    val phone: String? = null,
    val licenseNo: String? = null,
    val licensePhotoUrl: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class CreateDriverRequest(
    val fullName: String,
    val phone: String? = null,
    val licenseNo: String? = null,
    val driverEmail: String? = null,
    val driverUserId: Int? = null,
    val vehicleId: String? = null,
    val licensePhotoUrl: String? = null,
    val licenseImageUri: String? = null
)

data class AssignmentDto(
    val id: String = "",
    val requestId: String = "",
    val carrierId: Int = 0,
    val vehicleId: String? = null,
    val driverId: String? = null,
    val driverUserId: Int? = null,
    val driverEmail: String? = null,
    val status: String = "pending_driver",
    val autoAssigned: Int = 0,
    val acceptedAt: String? = null,
    val notes: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class CreateAssignmentRequest(
    val requestId: String,
    val vehicleId: String? = null,
    val driverId: String? = null,
    val notes: String? = null
)

data class CarrierFleetResponseDto(
    val vehicles: List<VehicleDto> = emptyList(),
    val drivers: List<DriverDto> = emptyList(),
    val jobs: List<LoadItemDto> = emptyList(),
    val assignments: List<AssignmentDto> = emptyList()
)

data class DriverAssignmentDto(
    val id: String = "",
    val requestId: String = "",
    val carrierId: Int = 0,
    val vehicleId: String? = null,
    val driverId: String? = null,
    val driverUserId: Int? = null,
    val driverEmail: String? = null,
    val status: String = "pending_driver",
    val autoAssigned: Int = 0,
    val loadTitle: String? = null,
    val pickupAddress: String? = null,
    val deliveryAddress: String? = null,
    val weightKg: Double? = null,
    val vehicleType: String? = null,
    val loadStatus: String? = null,
    val vehiclePlate: String? = null,
    val vehicleBrandModel: String? = null,
    val acceptedAt: String? = null,
    val updatedAt: String? = null
)

data class DriverRespondRequest(
    val accept: Boolean,
    val startTransit: Boolean = true
)

data class LiveLocationDto(
    val carrierId: Int = 0,
    val driverUserId: Int? = null,
    val driverName: String? = null,
    val vehiclePlate: String? = null,
    val activeRequestId: String? = null,
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val speedKmh: Double? = null,
    val heading: Double? = null,
    val updatedAt: String? = null
)

data class UpdateLocationRequest(
    val latitude: Double,
    val longitude: Double,
    val speedKmh: Double? = null,
    val heading: Double? = null,
    val activeRequestId: String? = null,
    val vehiclePlate: String? = null
)

// ==================== LEADS ====================

data class LeadCreateRequest(
    @SerializedName("full_name") val fullName: String,
    val email: String? = null,
    val phone: String? = null,
    val message: String? = null,
    val source: String = "android"
)
