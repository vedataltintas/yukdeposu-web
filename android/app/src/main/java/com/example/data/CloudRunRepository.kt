package com.example.data

import com.google.gson.Gson
import kotlinx.coroutines.CancellationException
import retrofit2.HttpException

/**
 * Web projesindeki Cloud SQL PostgreSQL + Cloud Run Express backend'i ile
 * doğrudan haberleşen Android repository sınıfı.
 */
class CloudRunRepository(
    private val api: WebApiService = WebApiClient.create()
) {
    private val gson = Gson()

    private suspend inline fun <T> safeCall(crossinline block: suspend () -> T): Result<T> {
        return try {
            Result.success(block())
        } catch (e: CancellationException) {
            throw e
        } catch (e: HttpException) {
            val rawError = runCatching { e.response()?.errorBody()?.string() }.getOrNull()
            val parsedMsg = runCatching {
                gson.fromJson(rawError, ApiErrorResponse::class.java)?.error
            }.getOrNull()
            Result.failure(IllegalStateException(parsedMsg ?: "HTTP ${e.code()}: ${e.message()}"))
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    // ==================== AUTH & DASHBOARD ====================

    suspend fun syncCurrentUser(): Result<DbUserDto> = safeCall {
        api.getMe()
    }

    suspend fun updateProfile(
        fullName: String? = null,
        phone: String? = null,
        companyName: String? = null,
        taxNo: String? = null,
        taxOffice: String? = null,
        address: String? = null,
        role: String? = null
    ): Result<DbUserDto> = safeCall {
        api.updateProfile(
            ProfileUpdateRequest(
                fullName = fullName?.trim(),
                phone = phone?.trim(),
                companyName = companyName?.trim(),
                taxNo = taxNo?.trim(),
                taxOffice = taxOffice?.trim(),
                address = address?.trim(),
                role = role
            )
        )
    }

    suspend fun getDashboardSummary(): Result<DashboardSummaryDto> = safeCall {
        api.getDashboardSummary()
    }

    suspend fun getNotifications(): Result<NotificationsResponseDto> = safeCall {
        api.getNotifications()
    }

    suspend fun markNotificationsRead(id: String? = null): Result<Unit> = safeCall {
        api.markNotificationsRead(MarkNotificationsReadRequest(id))
        Unit
    }

    // ==================== LOADS & MESSAGES ====================

    suspend fun getLoads(
        scope: String = "all",
        vehicleType: String? = null,
        query: String? = null
    ): Result<List<LoadItemDto>> = safeCall {
        api.getLoads(
            scope = scope,
            vehicleType = vehicleType?.takeIf { it.isNotBlank() },
            query = query?.takeIf { it.isNotBlank() }
        )
    }

    suspend fun createLoad(request: CreateLoadRequest): Result<LoadItemDto> = safeCall {
        api.createLoad(request)
    }

    suspend fun getLoadDetail(requestId: String): Result<LoadDetailResponseDto> = safeCall {
        api.getLoadDetail(requestId)
    }

    suspend fun updateLoadStatus(
        requestId: String,
        status: String,
        recipientName: String? = null,
        recipientPhone: String? = null,
        recipientRole: String? = null
    ): Result<LoadItemDto> = safeCall {
        api.updateLoadStatus(
            requestId,
            UpdateLoadStatusRequest(
                status = status,
                recipientName = recipientName?.trim(),
                recipientPhone = recipientPhone?.trim(),
                recipientRole = recipientRole?.trim()
            )
        )
    }

    suspend fun sendJobMessage(requestId: String, content: String): Result<JobMessageDto> = safeCall {
        api.postJobMessage(requestId, CreateJobMessageRequest(content = content.trim()))
    }

    // ==================== OFFERS & CONTRACTS ====================

    suspend fun submitOffer(
        requestId: String,
        price: Double,
        message: String? = null,
        vehicleId: String? = null,
        vehiclePlate: String? = null,
        vehicleBrandModel: String? = null
    ): Result<OfferDto> = safeCall {
        api.submitOffer(
            requestId,
            CreateOfferRequest(
                price = price,
                message = message?.trim(),
                vehicleId = vehicleId,
                vehiclePlate = vehiclePlate,
                vehicleBrandModel = vehicleBrandModel
            )
        )
    }

    suspend fun getMyOffers(): Result<List<OfferDto>> = safeCall { api.getMyOffers() }

    suspend fun getIncomingOffers(): Result<List<OfferDto>> = safeCall { api.getIncomingOffers() }

    suspend fun updateOfferStatus(offerId: String, status: String): Result<Unit> = safeCall {
        api.updateOfferStatus(offerId, OfferActionRequest(status = status))
        Unit
    }

    suspend fun sendCounterOffer(
        offerId: String,
        counterPrice: Double,
        note: String? = null
    ): Result<OfferDto> = safeCall {
        api.sendCounterOffer(offerId, CounterOfferRequest(counterPrice, note?.trim()))
    }

    suspend fun getContracts(): Result<List<ContractDto>> = safeCall { api.getContracts() }

    suspend fun signContract(contractId: String): Result<ContractDto> = safeCall {
        api.signContract(contractId)
    }

    // ==================== CARRIER FLEET & DRIVER ====================

    suspend fun getCarrierFleet(): Result<CarrierFleetResponseDto> = safeCall {
        api.getCarrierFleet()
    }

    suspend fun addVehicle(request: CreateVehicleRequest): Result<VehicleDto> = safeCall {
        api.addVehicle(request)
    }

    suspend fun deleteVehicle(vehicleId: String): Result<Unit> = safeCall {
        api.deleteVehicle(vehicleId)
        Unit
    }

    suspend fun addDriver(request: CreateDriverRequest): Result<DriverDto> = safeCall {
        api.addDriver(request)
    }

    suspend fun deleteDriver(driverId: String): Result<Unit> = safeCall {
        api.deleteDriver(driverId)
        Unit
    }

    suspend fun assignToTask(
        requestId: String,
        vehicleId: String? = null,
        driverId: String? = null,
        notes: String? = null
    ): Result<AssignmentDto> = safeCall {
        api.assignToTask(
            CreateAssignmentRequest(
                requestId = requestId,
                vehicleId = vehicleId,
                driverId = driverId,
                notes = notes?.trim()
            )
        )
    }

    suspend fun getDriverAssignments(): Result<List<DriverAssignmentDto>> = safeCall {
        api.getDriverAssignments()
    }

    suspend fun respondDriverAssignment(
        assignmentId: String,
        accept: Boolean,
        startTransit: Boolean = true
    ): Result<String?> = safeCall {
        api.respondDriverAssignment(
            assignmentId,
            DriverRespondRequest(accept = accept, startTransit = startTransit)
        ).status
    }

    suspend fun updateLiveLocation(
        latitude: Double,
        longitude: Double,
        speedKmh: Double? = null,
        heading: Double? = null,
        activeRequestId: String? = null,
        vehiclePlate: String? = null
    ): Result<LiveLocationDto> = safeCall {
        api.updateLiveLocation(
            UpdateLocationRequest(
                latitude = latitude,
                longitude = longitude,
                speedKmh = speedKmh,
                heading = heading,
                activeRequestId = activeRequestId,
                vehiclePlate = vehiclePlate
            )
        )
    }
}
