import { Module } from "@nestjs/common"

import { IntegrationLogModule } from "@/common/integration-log/integration-log.module"
import { AssistantModule } from "@/modules/v1/assistant/assistant.module"

import { MockTrackingSource } from "./connectors/mock/mock.connector"
import { StatusExplanationsController } from "./status-explanations.controller"
import { StatusExplanationsRepository } from "./status-explanations.repository"
import { StatusExplanationsService } from "./status-explanations.service"
import { TrackingCircuitBreaker } from "./tracking-circuit-breaker"
import { TrackingConnectorSettingsService } from "./tracking-connector-settings.service"
import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import { TrackingConnectorsController } from "./tracking-connectors.controller"
import { TrackingConnectorsRepository } from "./tracking-connectors.repository"
import { TrackingConnectorsService } from "./tracking-connectors.service"
import { TrackingLookupGateway } from "./tracking-lookup.gateway"
import { TrackingResultCache } from "./tracking-result-cache"
import { TRACKING_SOURCES, type TrackingSource } from "./tracking-source"
import { TRACKING_CONFIG, trackingConfigFromEnv } from "./tracking.config"
import { TrackingRepository } from "./tracking.repository"
import { TrackingService } from "./tracking.service"

/**
 * New connectors are added to TRACKING_SOURCES. TRACKING_CONNECTOR is the default until an
 * administrator picks the active connector on the connectors screen (TRK-3).
 */
@Module({
	imports: [AssistantModule, IntegrationLogModule],
	controllers: [StatusExplanationsController, TrackingConnectorsController],
	providers: [
		MockTrackingSource,
		{
			provide: TRACKING_SOURCES,
			useFactory: (mock: MockTrackingSource): TrackingSource[] => [mock],
			inject: [MockTrackingSource],
		},
		{ provide: TRACKING_CONFIG, useFactory: trackingConfigFromEnv },
		TrackingConnectorRegistry,
		TrackingConnectorSettingsService,
		TrackingCircuitBreaker,
		TrackingResultCache,
		TrackingLookupGateway,
		TrackingConnectorsRepository,
		TrackingConnectorsService,
		TrackingService,
		TrackingRepository,
		StatusExplanationsRepository,
		StatusExplanationsService,
	],
	exports: [TrackingService, TrackingRepository],
})
export class TrackingModule {}
