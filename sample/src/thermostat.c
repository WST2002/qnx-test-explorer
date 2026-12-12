#include "thermostat.h"

#include <errno.h>
#include <sys/slog2.h>

static slog2_buffer_t log_buffer;

void thermostat_log_init(void)
{
    slog2_buffer_set_config_t config = {0};
    config.buffer_set_name = "thermostat";
    config.num_buffers = 1;
    config.verbosity_level = SLOG2_DEBUG1;
    config.buffer_config[0].buffer_name = "control";
    config.buffer_config[0].num_pages = 4;
    if (slog2_register(&config, &log_buffer, 0) == 0) {
        slog2_set_default_buffer(log_buffer);
    }
}

void thermostat_init(thermostat_t *t, int32_t low_milli_celsius, int32_t high_milli_celsius)
{
    t->low_milli_celsius = low_milli_celsius;
    t->high_milli_celsius = high_milli_celsius;
    t->heater_on = 0;
}

int thermostat_update(thermostat_t *t, int32_t milli_celsius)
{
    if (milli_celsius < t->low_milli_celsius) {
        t->heater_on = 1;
        slog2f(NULL, 1, SLOG2_INFO, "reading %d below low limit %d: heater on", milli_celsius, t->low_milli_celsius);
    } else if (milli_celsius > t->low_milli_celsius) {
        t->heater_on = 0;
        slog2f(NULL, 2, SLOG2_INFO, "reading %d above limit %d: heater off", milli_celsius, t->low_milli_celsius);
    }
    return t->heater_on;
}

void thermostat_serve(thermostat_t *t, int chid)
{
    for (;;) {
        thermostat_msg_t msg;
        rcvid_t rcvid = MsgReceive(chid, &msg, sizeof(msg), NULL);
        if (rcvid <= 0) {
            slog2f(NULL, 3, SLOG2_NOTICE, "pulse or error on channel %d: server stops", chid);
            return;
        }
        if (msg.type != THERMOSTAT_MSG_READING) {
            slog2f(NULL, 4, SLOG2_WARNING, "unknown message type %u rejected", (unsigned)msg.type);
            MsgError(rcvid, ENOSYS);
            continue;
        }
        thermostat_reply_t reply = {thermostat_update(t, msg.milli_celsius)};
        MsgReply(rcvid, 0, &reply, sizeof(reply));
    }
}
