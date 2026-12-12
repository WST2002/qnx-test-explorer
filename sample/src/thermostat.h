#pragma once

#include <stdint.h>
#include <sys/iomsg.h>
#include <sys/neutrino.h>

#define THERMOSTAT_MSG_READING (_IO_MAX + 1)

typedef struct {
    uint16_t type;
    int32_t milli_celsius;
} thermostat_msg_t;

typedef struct {
    int32_t heater_on;
} thermostat_reply_t;

typedef struct {
    int32_t low_milli_celsius;
    int32_t high_milli_celsius;
    int32_t heater_on;
} thermostat_t;

#ifdef __cplusplus
extern "C" {
#endif

void thermostat_log_init(void);
void thermostat_init(thermostat_t *t, int32_t low_milli_celsius, int32_t high_milli_celsius);
int thermostat_update(thermostat_t *t, int32_t milli_celsius);

/* Serves THERMOSTAT_MSG_READING messages on chid until a pulse arrives. */
void thermostat_serve(thermostat_t *t, int chid);

#ifdef __cplusplus
}
#endif
