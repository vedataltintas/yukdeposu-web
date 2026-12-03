package com.example.data

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface WebApiService {

    // ==================== PUBLIC ====================

    @GET("health")
    suspend fun health(): Map<String, Any>

    @GET("public/loads")
    suspend fun getPublicLoads(): List<LoadItemDto>

    @POST("public/leads")
    suspend fun createPublicLead(@Body body: LeadCreateRequest): Map<String, Any>

    // ==================== AUTH & PROFILE ====================

    @GET("auth/me")
    suspend fun getMe(): DbUserDto

    @PATCH("auth/profile")
    suspend fun updateProfile(@Body body: ProfileUpdateRequest): DbUserDto

    // ==================== DASHBOARD & NOTIFICATIONS ====================

    @GET("dashboard/summary")
    suspend fun getDashboardSummary(): DashboardSummaryDto

    @GET("notifications")
    suspend fun getNotifications(): NotificationsResponseDto

    @POST("notifications/read")
    suspend fun markNotificationsRead(@Body body: MarkNotificationsReadRequest = MarkNotificationsReadRequest()): OkResponse

    // ==================== LOADS & MESSAGES ====================

    @GET("loads")
    suspend fun getLoads(
        @Query("scope") scope: String = "all",
        @Query("vehicleType") vehicleType: String? = null,
        @Query("q") query: String? = null
    ): List<LoadItemDto>

    @POST("loads")
    suspend fun createLoad(@Body body: CreateLoadRequest): LoadItemDto

    @GET("loads/{id}")
    suspend fun getLoadDetail(@Path("id") requestId: String): LoadDetailResponseDto

    @PATCH("loads/{id}/status")
    suspend fun updateLoadStatus(
        @Path("id") requestId: String,
        @Body body: UpdateLoadStatusRequest
    ): LoadItemDto

    @POST("loads/{id}/messages")
    suspend fun postJobMessage(
        @Path("id") requestId: String,
        @Body body: CreateJobMessageRequest
    ): JobMessageDto

    // ==================== OFFERS & CONTRACTS ====================

    @POST("loads/{id}/offers")
    suspend fun submitOffer(
        @Path("id") requestId: String,
        @Body body: CreateOfferRequest
    ): OfferDto

    @GET("offers/mine")
    suspend fun getMyOffers(): List<OfferDto>

    @GET("offers/incoming")
    suspend fun getIncomingOffers(): List<OfferDto>

    @PATCH("offers/{id}")
    suspend fun updateOfferStatus(
        @Path("id") offerId: String,
        @Body body: OfferActionRequest
    ): OkResponse

    @PATCH("offers/{id}/counter")
    suspend fun sendCounterOffer(
        @Path("id") offerId: String,
        @Body body: CounterOfferRequest
    ): OfferDto

    @GET("contracts")
    suspend fun getContracts(): List<ContractDto>

    @POST("contracts/{id}/sign")
    suspend fun signContract(@Path("id") contractId: String): ContractDto

    // ==================== CARRIER FLEET & DRIVER ====================

    @GET("carrier/fleet")
    suspend fun getCarrierFleet(): CarrierFleetResponseDto

    @POST("carrier/vehicles")
    suspend fun addVehicle(@Body body: CreateVehicleRequest): VehicleDto

    @DELETE("carrier/vehicles/{id}")
    suspend fun deleteVehicle(@Path("id") vehicleId: String): OkResponse

    @POST("carrier/drivers")
    suspend fun addDriver(@Body body: CreateDriverRequest): DriverDto

    @DELETE("carrier/drivers/{id}")
    suspend fun deleteDriver(@Path("id") driverId: String): OkResponse

    @POST("carrier/assignments")
    suspend fun assignToTask(@Body body: CreateAssignmentRequest): AssignmentDto

    @GET("driver/assignments")
    suspend fun getDriverAssignments(): List<DriverAssignmentDto>

    @POST("driver/assignments/{id}/respond")
    suspend fun respondDriverAssignment(
        @Path("id") assignmentId: String,
        @Body body: DriverRespondRequest
    ): OkResponse

    @POST("carrier/location")
    suspend fun updateLiveLocation(@Body body: UpdateLocationRequest): LiveLocationDto
}
